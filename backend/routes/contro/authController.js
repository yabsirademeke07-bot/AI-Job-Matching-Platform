const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), override: true });
const pool = require('../connection');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { getJwtSecret } = require('../../config/jwt');
const { issueOtp, verifyOtp } = require('../../services/otpService');

const JWT_SECRET = getJwtSecret();
const JWT_EXPIRY = '7d';
const smtpUser = process.env.EMAIL_USER?.trim() || '';
const smtpPassword = process.env.EMAIL_APP_PASSWORD?.replace(/\s+/g, '') || '';
const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
const smtpPort = Number(process.env.SMTP_PORT || 465);

const transporter = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: smtpPort === 465,
  auth: {
    user: smtpUser,
    pass: smtpPassword,
  },
});

// verify transporter on startup
transporter.verify()
  .then(() => console.log('Email transporter ready'))
  .catch(err => {
    console.error('Transporter verify failed:', {
      message: err && err.message,
      code: err && err.code,
      response: err && err.response,
      responseCode: err && err.responseCode,
      stack: err && err.stack
    });
  });

// Helper: Send Mail Function (With detailed debugging logs)
const sendEmail = async ({ to, subject, html }) => {
  try {
    const info = await transporter.sendMail({
      from: `EthioSolve AI <${process.env.EMAIL_USER}>`,
      to,
      subject,
      html,
    });
    console.log('✅ Email sent successfully:', info.response);
    return true;
  } catch (error) {
    console.error('❌ Email sending error details:', error);
    return false;
  }
};

// ==========================================
// CONTROLLER FUNCTIONS
// ==========================================

// 1. REGISTER STEP 1: SEND OTP
const sendOTP = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required.' });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Check if user exists
    const [existingUser] = await pool.query('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existingUser.length > 0) {
      return res.status(400).json({ error: 'Email is already registered.' });
    }

    await issueOtp({ dbClient: pool, email: cleanEmail, purpose: 'registration' });

    return res.status(200).json({ message: 'OTP sent successfully', email: cleanEmail });
  } catch (error) {
    console.error('Send OTP error:', error);
    return res.status(error.status || 500).json({
      error: error.code === 'OTP_EMAIL_DELIVERY_FAILED'
        ? error.message
        : 'Unable to send a verification code. Please try again later.',
    });
  }
};

// 2. RESEND OTP
const resendOTP = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    const cleanEmail = email.toLowerCase().trim();
    await issueOtp({ dbClient: pool, email: cleanEmail, purpose: 'registration' });

    return res.status(200).json({ message: 'OTP resent successfully' });
  } catch (error) {
    console.error('Resend OTP error:', error);
    return res.status(error.status || 500).json({
      error: error.code === 'OTP_EMAIL_DELIVERY_FAILED'
        ? error.message
        : 'Unable to resend the verification code. Please try again later.',
    });
  }
};

// 3. REGISTER STEP 2: VERIFY OTP & CREATE ACCOUNT
const register = async (req, res) => {
  try {
    const { fullName, email, phone, password, confirmPassword, otp, role } = req.body;

    if (!fullName || !email || !password || !confirmPassword || !otp) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const cleanEmail = email.toLowerCase().trim();

    await verifyOtp({ dbClient: pool, email: cleanEmail, otpCode: otp, purpose: 'registration' });

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    const userRole = role || 'job_seeker';

    // Create user in DB
    const [userResult] = await pool.query(
      'INSERT INTO users (full_name, email, phone, password, role, is_verified) VALUES (?, ?, ?, ?, ?, ?)',
      [fullName, cleanEmail, phone || null, hashedPassword, userRole, true]
    );

    const userId = userResult.insertId;

    // Create a job seeker profile when applicable.
    if (userRole === 'job_seeker') {
      await pool.query(
        'INSERT INTO job_seeker_profiles (user_id, profile_completion_percentage) VALUES (?, ?)',
        [userId, 20]
      );
    }

    // Generate JWT Token
    const token = jwt.sign({ userId, email: cleanEmail, role: userRole }, JWT_SECRET, { expiresIn: JWT_EXPIRY });

    return res.status(201).json({
      message: 'Registration successful',
      token,
      userId,
      role: userRole,
    });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(error.status || 500).json({
      error: error.code?.startsWith('OTP_')
        ? error.message
        : 'Internal server error',
    });
  }
};

// 4. STANDARD PASSWORD LOGIN
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const cleanEmail = email.toLowerCase().trim();

    const [users] = await pool.query('SELECT * FROM users WHERE email = ? AND is_active = TRUE', [cleanEmail]);

    if (users.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = users[0];
    const passwordValid = await bcrypt.compare(password, user.password);

    if (!passwordValid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const normalizedRole = String(user.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (['admin', 'super_admin', 'superadmin'].includes(normalizedRole)) {
      const { password: ignoredPassword, ...safeUser } = user;
      safeUser.role = normalizedRole === 'superadmin' ? 'super_admin' : normalizedRole;
      safeUser.is_verified = true;
      safeUser.isVerified = true;
      safeUser.emailVerified = true;
      safeUser.onboardingCompleted = true;
      const token = jwt.sign(
        { id: user.id, userId: user.id, email: cleanEmail, role: 'admin', isAdmin: true },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRY }
      );
      return res.status(200).json({
        success: true,
        token,
        user: safeUser,
        requires_otp: false,
        requiresOtp: false,
        otpRequired: false,
        emailVerified: true,
        onboardingCompleted: true,
        redirect_to: '/admin/dashboard',
      });
    }

    if (!user.is_verified) {
      return res.status(403).json({ error: 'Please verify your email before signing in.' });
    }
    await issueOtp({ dbClient: pool, email: cleanEmail, purpose: 'login' });
    return res.status(200).json({ success: true, requires_otp: true, email: cleanEmail });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(error.status || 500).json({
      error: error.code === 'OTP_EMAIL_DELIVERY_FAILED'
        ? error.message
        : 'Internal server error',
    });
  }
};

// 5. PASSWORDLESS MAGIC LINK REQUEST
const requestMagicLink = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    const cleanEmail = email.toLowerCase().trim();

    const [users] = await pool.query('SELECT id, full_name, role FROM users WHERE email = ?', [cleanEmail]);

    if (users.length === 0) {
      return res.status(404).json({ error: 'No account found with this email address.' });
    }

    const user = users[0];

    // Create 15-minute Magic Token
    const magicToken = jwt.sign({ userId: user.id, email: cleanEmail, role: user.role }, JWT_SECRET, {
      expiresIn: '15m',
    });

    const frontendUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173';
    const magicLink = `${frontendUrl}/verify-magic-link?token=${magicToken}`;

    const sent = await sendEmail({
      to: cleanEmail,
      subject: 'EthioSolve AI - Your Passwordless Login Link',
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px;">
          <h2>Passwordless Sign-In</h2>
          <p>Click the link below to sign in to your EthioSolve account:</p>
          <a href="${magicLink}" style="background-color: #2563eb; color: white; padding: 10px 20px; text-decoration: none; border-radius: 8px; display: inline-block;">Log In Now</a>
          <p style="margin-top: 15px; font-size: 12px; color: #666;">This link expires in 15 minutes.</p>
        </div>
      `,
    });

    if (!sent) {
      return res.status(500).json({ error: 'Failed to send magic link email' });
    }

    return res.status(200).json({ message: 'Magic link sent successfully' });
  } catch (error) {
    console.error('Magic Link error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// 6. STANDALONE OTP VERIFICATION
const verifyOTP = async (req, res) => {
  try {
    const { email, otp, purpose = 'registration' } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ error: 'Email and OTP are required' });
    }
    if (!['registration', 'email-verification', 'login'].includes(purpose)) {
      return res.status(400).json({ error: 'Invalid OTP purpose.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanOtp = otp.toString().trim();
    await verifyOtp({ dbClient: pool, email: cleanEmail, otpCode: cleanOtp, purpose });

    const [userRows] = await pool.query(
      'SELECT id, full_name, email, role, is_active, is_verified FROM users WHERE email = ?',
      [cleanEmail]
    );
    if (userRows.length === 0) {
      return res.status(200).json({ message: 'OTP verified successfully, proceed to completion', verified: true });
    }

    const user = userRows[0];
    if (!user.is_active) return res.status(403).json({ error: 'This account is inactive.' });
    if (purpose === 'login' && !user.is_verified) {
      return res.status(403).json({ error: 'Please verify your email before signing in.' });
    }
    if (purpose !== 'login') {
      await pool.query("UPDATE users SET is_verified = TRUE, auth_status = 'active' WHERE id = ?", [user.id]);
      user.is_verified = true;
    }
    const token = jwt.sign({ userId: user.id, role: user.role, email: user.email }, JWT_SECRET, { expiresIn: JWT_EXPIRY });

    return res.status(200).json({
      message: 'OTP verified successfully',
      token,
      user
    });
  } catch (error) {
    console.error('Verify OTP error:', error);
    return res.status(error.status || 500).json({
      error: error.code?.startsWith('OTP_')
        ? error.message
        : 'Unable to verify the code. Please try again later.',
    });
  }
};

// Set a user's role during OAuth or onboarding.
const setRole = async (req, res) => {
  try {
    const { userId, role } = req.body;

    if (!userId || !role) {
      return res.status(400).json({ error: 'User ID and Role are required' });
    }

    const formattedRole = role === 'seeker' ? 'job_seeker' : role;

    const [result] = await pool.query('UPDATE users SET role = ? WHERE id = ?', [formattedRole, userId]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const [rows] = await pool.query('SELECT id, full_name, email, role FROM users WHERE id = ?', [userId]);
    const updatedUser = rows[0];

    const token = jwt.sign(
      { userId: updatedUser.id, role: updatedUser.role, email: updatedUser.email },
      getJwtSecret(),
      { expiresIn: JWT_EXPIRY }
    );

    return res.status(200).json({ message: 'Role updated successfully', user: updatedUser, token });
  } catch (error) {
    console.error('Set Role error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// 8. APPLY FOR JOB (QUICK APPLY WITH CV UPLOAD)
const applyForJob = async (req, res) => {
  try {
    const { jobId } = req.body;
    const applicantId = req.user?.userId || req.user?.id;

    if (!jobId) {
      return res.status(400).json({ success: false, message: 'Job ID is required' });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Please upload a CV or resume.',
      });
    }

    const cvUrl = req.file.path || req.file.filename;

    const [result] = await pool.query(
      'INSERT INTO applications (job_id, applicant_id, cv_url, status) VALUES (?, ?, ?, ?)',
      [jobId, applicantId, cvUrl, 'pending']
    );

    return res.status(201).json({
      success: true,
      message: 'Your application and CV were submitted successfully.',
      data: {
        applicationId: result.insertId,
        jobId,
        applicantId,
        cvUrl,
      },
    });
  } catch (error) {
    console.error('Apply for job error:', error);
    return res.status(500).json({
      success: false,
      message: 'An error occurred while submitting your application.',
      error: error.message,
    });
  }
};

// ==========================================
// UNIFIED EXPORTS
// ==========================================
module.exports = {
  sendOTP,
  resendOTP,
  register,
  login,
  requestMagicLink,
  verifyOTP,
  setRole,
  applyForJob,
};