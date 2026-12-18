const express = require('express');
const crypto = require('node:crypto');
const passport = require('passport');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('../connection'); // Database Connection Path
const { validateSignUp } = require('../middleware/validateAuth');
const { getJwtSecret } = require('../config/jwt');
const { issueOtp, verifyOtp } = require('../services/otpService');
const { notifyAdminEvent } = require('../services/telegramNotifier');
const { isGoogleOAuthConfigured } = require('../config/googleOAuth');
const { getOnboardingState } = require('../services/onboardingStateService');

const router = express.Router();
const requireGoogleOAuth = (req, res, next) => {
  if (!isGoogleOAuthConfigured()) {
    const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
    return res.redirect(`${clientUrl}/login?error=google_not_configured`);
  }
  next();
};
const resolveEffectiveRole = (role) => {
  const value = String(role || 'job_seeker').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (value === 'superadmin') return 'super_admin';
  return ['super_admin', 'admin', 'employer', 'job_seeker'].includes(value) ? value : 'job_seeker';
};
const logOtpRequest = (req) => {
  console.log('🚀 [OTP DEBUG] Received request:', {
    path: req.originalUrl,
    bodyKeys: Object.keys(req.body || {}),
    emailDefined: Boolean(req.body?.email),
  });
};

const findLoginUser = async (email) => {
  const [rows] = await db.query(
    'SELECT id, full_name, email, password, role, is_verified, phone, is_active, auth_provider, google_id, seeker_onboarded, employer_onboarded, last_active_role, last_active_page, last_state_payload FROM users WHERE email = ? LIMIT 1',
    [email]
  );
  return rows[0] || null;
};

const getLoginUserDetails = async (user) => {
  const onboardingState = await getOnboardingState(db, user.id);
  const { password: ignoredPassword, is_active: ignoredActive, ...safeUser } = user;
  const role = resolveEffectiveRole(user.role);
  const isAdmin = ['admin', 'super_admin'].includes(role);
  const emailVerified = isAdmin || Boolean(user.is_verified);
  return {
    ...safeUser,
    role,
    is_verified: emailVerified,
    isEmailVerified: emailVerified,
    isVerified: emailVerified,
    emailVerified,
    onboardingCompleted: isAdmin || onboardingState.onboardingCompleted,
    onboarding_completed: isAdmin || Boolean(user.onboarding_completed),
    auth_provider: user.auth_provider || 'password',
    isAdmin,
    isSuperAdmin: role === 'super_admin',
    has_cv: onboardingState.cvCompleted,
    seeker_onboarded: role === 'job_seeker' && onboardingState.isComplete,
    employer_onboarded: role === 'employer' && onboardingState.isComplete,
    last_active_role: isAdmin ? (user.last_active_role || 'admin') : (user.last_active_role || 'seeker'),
    onboarding_step: onboardingState.step,
    onboardingState,
  };
};

const initiateLoginOtp = async (req, res) => {
  logOtpRequest(req);
  const cleanEmail = String(req.body.email || '').trim().toLowerCase();
  if (!cleanEmail) return res.status(400).json({ success: false, message: 'Email is required.' });
  if (!req.body.password) return res.status(400).json({ success: false, message: 'Email and password are required.' });

  try {
    const user = await findLoginUser(cleanEmail);
    if (!user) {
      return res.status(404).json({
        success: false,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'No account is registered with this email yet. Please sign up first.',
      });
    }
    if (!user.is_active) return res.status(403).json({ success: false, message: 'This account is currently unavailable. Please contact support.' });
    if (!user.password || !(await bcrypt.compare(String(req.body.password), user.password))) {
      return res.status(401).json({ success: false, message: 'Incorrect password. Please try again.' });
    }
    const effectiveRole = resolveEffectiveRole(user.role);
    if (effectiveRole !== user.role) {
      await db.query('UPDATE users SET role = ? WHERE id = ?', [effectiveRole, user.id]);
      user.role = effectiveRole;
    }
    const safeUser = await getLoginUserDetails(user);
    const isAdmin = ['admin', 'super_admin'].includes(safeUser.role);
    const onboardingState = safeUser.onboardingState;
    if (isAdmin) {
      const token = jwt.sign(
        { id: user.id, email: user.email, role: 'admin', isAdmin: true },
        getJwtSecret(),
        { expiresIn: '7d' },
      );
      return res.json({
        success: true,
        token,
        user: safeUser,
        requires_otp: false,
        requiresOtp: false,
        otpRequired: false,
        requires_verification: false,
        requiresRoleSelection: false,
        emailVerified: true,
        onboardingCompleted: true,
        onboarding_step: 'completed',
        onboardingState,
        redirect_to: '/admin/dashboard',
      });
    }

    if (!user.is_verified) {
      await issueOtp({ dbClient: db, email: cleanEmail, purpose: 'registration' });
      return res.status(403).json({
        success: false,
        requires_verification: true,
        email: cleanEmail,
        onboardingState,
        emailDelivered: true,
        message: 'Your account is not verified. A new verification code has been sent to your email.',
      });
    }

    await issueOtp({ dbClient: db, email: cleanEmail, purpose: 'login' });
    return res.json({
      success: true,
      requires_otp: true,
      email: cleanEmail,
      onboardingState,
      emailDelivered: true,
      message: 'OTP verification code sent to your email.',
    });
  } catch (error) {
    console.error('❌ [OTP LOGIN ERROR]:', error);
    if (error.code === 'OTP_RATE_LIMITED') {
      try {
        const [activeOtps] = await db.query(
          `SELECT expires_at FROM otps
           WHERE email = ? AND purpose = 'login' AND is_used = 0
           ORDER BY id DESC LIMIT 1`,
          [cleanEmail]
        );
        if (activeOtps.length > 0 && new Date(activeOtps[0].expires_at).getTime() > Date.now()) {
          const expiresAt = new Date(activeOtps[0].expires_at).getTime();
          const loginUser = await findLoginUser(cleanEmail);
          const onboardingState = loginUser ? await getOnboardingState(db, loginUser.id) : null;
          return res.status(200).json({
            success: true,
            requires_otp: true,
            active_code: true,
            email: cleanEmail,
            onboardingState,
            retry_after_seconds: Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)),
            message: 'A valid login code is already active. Enter that code to continue.',
          });
        }
      } catch (lookupError) {
        console.error('❌ [ACTIVE LOGIN OTP LOOKUP ERROR]:', lookupError);
        return res.status(500).json({
          success: false,
          error: lookupError.message,
          ...(process.env.NODE_ENV !== 'production' ? { stack: lookupError.stack } : {}),
        });
      }
      return res.status(429).json({ success: false, message: error.message });
    }
    return res.status(error.status || 500).json({
      success: false,
      message: error.code === 'OTP_EMAIL_DELIVERY_FAILED'
        ? error.message
        : 'Unable to send a verification code. Please try again later.',
    });
  }
};

router.post(['/login', '/login-init', '/send-login-otp'], initiateLoginOtp);

router.post('/telegram-sso/exchange', async (req, res) => {
  const suppliedToken = String(req.body?.token || '').trim();
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(suppliedToken)) {
    return res.status(400).json({ success: false, message: 'Invalid or expired admin sign-in link.' });
  }

  const tokenHash = crypto.createHash('sha256').update(suppliedToken).digest('hex');
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [[tokenRow]] = await connection.execute(
      `SELECT user_id FROM telegram_auth_tokens
       WHERE token_type = 'admin_sso' AND token_hash = ? AND expires_at > NOW() FOR UPDATE`,
      [tokenHash],
    );
    if (!tokenRow) {
      await connection.rollback();
      return res.status(401).json({ success: false, message: 'Admin sign-in link expired or already used.' });
    }

    const [[user]] = await connection.execute(
      `SELECT id, full_name, email, role, is_active
       FROM users WHERE id = ? LIMIT 1`,
      [tokenRow.user_id],
    );
    const effectiveRole = resolveEffectiveRole(user?.role);
    if (!user || !user.is_active || !['admin', 'super_admin'].includes(effectiveRole)) {
      await connection.execute(
        "DELETE FROM telegram_auth_tokens WHERE token_type = 'admin_sso' AND token_hash = ?",
        [tokenHash],
      );
      await connection.commit();
      return res.status(403).json({ success: false, message: 'This account is not authorized for admin access.' });
    }

    await connection.execute(
      "DELETE FROM telegram_auth_tokens WHERE token_type = 'admin_sso' AND token_hash = ?",
      [tokenHash],
    );
    if (user.role !== effectiveRole) {
      await connection.execute('UPDATE users SET role = ? WHERE id = ?', [effectiveRole, user.id]);
    }
    await connection.commit();

    const onboardingState = await getOnboardingState(db, user.id);
    const safeUser = {
      id: user.id,
      full_name: user.full_name,
      fullName: user.full_name,
      email: user.email,
      role: 'admin',
      isAdmin: true,
      isSuperAdmin: effectiveRole === 'super_admin',
      is_verified: true,
      isEmailVerified: true,
      isVerified: true,
      emailVerified: true,
      onboardingCompleted: true,
      onboarding_completed: true,
      auth_provider: 'telegram',
      onboardingState,
    };
    const sessionToken = jwt.sign(
      { id: user.id, email: user.email, role: 'admin', isAdmin: true },
      getJwtSecret(),
      { expiresIn: '7d' },
    );
    return res.json({ success: true, token: sessionToken, user: safeUser, redirect_to: onboardingState.route });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Telegram admin SSO exchange failed:', error);
    return res.status(500).json({ success: false, message: 'Unable to complete admin sign-in.' });
  } finally {
    if (connection) connection.release();
  }
});

router.post('/verify-login-otp', async (req, res) => {
  logOtpRequest(req);
  const cleanEmail = String(req.body.email || '').trim().toLowerCase();
  const enteredOtp = String(req.body.otp_code || req.body.otp || '').trim();
  if (!cleanEmail || !/^\d{6}$/.test(enteredOtp)) return res.status(400).json({ success: false, message: 'Invalid or expired OTP code.' });

  try {
    const [roleRows] = await db.query('SELECT role FROM users WHERE email = ? LIMIT 1', [cleanEmail]);
    if (['admin', 'super_admin'].includes(resolveEffectiveRole(roleRows[0]?.role))) {
      return res.status(400).json({
        success: false,
        requires_otp: false,
        requiresOtp: false,
        message: 'Admin accounts sign in with their password and do not use login OTP.',
      });
    }

    await verifyOtp({ dbClient: db, email: cleanEmail, otpCode: enteredOtp, purpose: 'login' });

    const user = await findLoginUser(cleanEmail);
    if (!user || !user.is_active) return res.status(404).json({ success: false, message: 'No account found with this email.' });
    if (!user.is_verified) return res.status(403).json({ success: false, message: 'Please verify your email before signing in.' });
    const effectiveRole = resolveEffectiveRole(user.role);
    if (effectiveRole !== user.role) {
      await db.query('UPDATE users SET role = ? WHERE id = ?', [effectiveRole, user.id]);
      user.role = effectiveRole;
    }
    const safeUser = await getLoginUserDetails(user);
    const isAdmin = ['admin', 'super_admin'].includes(safeUser.role);
    if (isAdmin && safeUser.last_active_role !== 'admin') {
      await db.query("UPDATE users SET last_active_role = 'admin' WHERE id = ?", [user.id]);
      safeUser.last_active_role = 'admin';
    }
    await db.query(`
      INSERT INTO user_activity_log
        (user_id, activity_type, description, details, ip_address, user_agent)
      VALUES (?, 'login', 'User signed in', ?, ?, ?)
    `, [user.id, JSON.stringify({ recordId: user.id, oldValues: null, newValues: { signedIn: true }, ipAddress: req.ip, userAgent: req.get('user-agent') }), req.ip, req.get('user-agent')]).catch((error) => console.warn('Login audit log skipped:', error.message));
    const token = jwt.sign(
      { id: user.id, email: user.email, role: isAdmin ? 'admin' : safeUser.role, isAdmin },
      getJwtSecret(),
      { expiresIn: '7d' },
    );
    return res.json({
      success: true,
      token,
      user: safeUser,
      requiresRoleSelection: !isAdmin && !safeUser.onboardingState.roleSelected,
      onboarding_step: safeUser.onboardingState.step,
      redirect_to: safeUser.onboardingState.route,
    });
  } catch (error) {
    console.error('❌ [LOGIN OTP VERIFY ERROR]:', error);
    return res.status(error.status || 500).json({
      success: false,
      message: error.code?.startsWith('OTP_')
        ? error.message
        : 'Unable to verify login OTP.',
    });
  }
});

// ==========================================
// Configure the Nodemailer email transporter.
// ==========================================
router.post(['/signup', '/register'], validateSignUp, async (req, res) => {
  const { fullName, email, password, phone, role } = req.body;
  const selectedRole = role === 'employer' || role === 'job_seeker' ? role : 'job_seeker';

  if (!fullName || !email || !password) {
    return res.status(400).json({ success: false, message: 'Full name, email, and password are required' });
  }

  let connection;
  try {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [existingUsers] = await connection.execute(
      'SELECT id, password, is_verified, is_active FROM users WHERE email = ? FOR UPDATE',
      [cleanEmail]
    );

    if (existingUsers.length > 0) {
      const existingUser = existingUsers[0];
      await connection.rollback();
      connection.release();
      connection = null;
      const passwordMatches = existingUser.password
        && await bcrypt.compare(password, existingUser.password);
      if (!existingUser.is_verified && existingUser.is_active && passwordMatches) {
        await issueOtp({
          dbClient: db,
          email: cleanEmail,
          purpose: 'registration',
        });
        const onboardingState = await getOnboardingState(db, existingUser.id);
        return res.status(200).json({
          success: true,
          requiresVerification: true,
          requires_otp: true,
          email: cleanEmail,
          userId: existingUser.id,
          onboardingState,
          emailDelivered: true,
          message: 'Your account is awaiting verification. A new verification code has been sent to your email.',
        });
      }
      return res.status(409).json({
        success: false,
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'You are already registered with this email. Please log in to continue.',
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const [result] = await connection.execute(
      `INSERT INTO users (full_name, email, phone, password, role, is_verified, auth_status, is_active)
       VALUES (?, ?, ?, ?, ?, FALSE, 'pending_verification', TRUE)`,
      [cleanName, cleanEmail, phone || null, hashedPassword, selectedRole]
    );
    const targetUserId = result.insertId;

    await connection.commit();
    await issueOtp({
      dbClient: db,
      email: cleanEmail,
      purpose: 'registration',
    });
    const onboardingState = await getOnboardingState(db, targetUserId);

    return res.status(201).json({
      success: true,
      requiresVerification: true,
      requires_otp: true,
      email: cleanEmail,
      userId: targetUserId,
      onboardingState,
      emailDelivered: true,
      message: 'Account created. A verification code has been sent to your email.',
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Signup Error:', error);
    return res.status(error.status || 500).json({
      success: false,
      message: error.code === 'OTP_EMAIL_DELIVERY_FAILED'
        ? error.message
        : 'Unable to create your account. Please try again later.',
    });
  } finally {
    if (connection) connection.release();
  }
});

// ==========================================
// Start Google login.
// ==========================================
router.get('/google', requireGoogleOAuth, (req, res, next) => {
  const role = req.query.role || 'pending';
  const loginHint = String(req.query.login_hint || '').trim();
  passport.authenticate('google', { 
    scope: ['profile', 'email'],
    state: role,
    ...(loginHint ? { loginHint } : {}),
  })(req, res, next);
});

// 3. Google OAuth Callback (Google Auth -> Frontend callback)
// ==========================================
router.get(
  '/google/callback',
  requireGoogleOAuth,
  (req, res, next) => {
    passport.authenticate('google', { session: false }, (error, user) => {
      if (error) {
        const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
        const databaseUnavailable = ['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND'].includes(error.code);
        console.error('Google OAuth callback failed:', error);
        return res.redirect(
          `${clientUrl}/login?error=${databaseUnavailable ? 'database_unavailable' : 'server_error'}`
        );
      }

      if (!user) {
        const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
        return res.redirect(`${clientUrl}/login?error=auth_failed`);
      }

      req.user = user;
      return next();
    })(req, res, next);
  },
  async (req, res) => {
    try {
      const user = req.user;
      const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

      if (!user || !user.email) {
        return res.redirect(`${clientUrl}/login?error=no_user_found`);
      }

      const normalizedRole = resolveEffectiveRole(user.role);
      if (normalizedRole !== user.role) {
        await db.query('UPDATE users SET role = ? WHERE id = ?', [normalizedRole, user.id]);
        user.role = normalizedRole;
      }
      const isAdmin = ['admin', 'super_admin'].includes(normalizedRole);
      const onboardingState = await getOnboardingState(db, user.id);
      const hasProfile = onboardingState.profileCompleted;
      const hasCv = onboardingState.cvCompleted;

      const token = jwt.sign(
        { id: user.id, email: user.email, role: isAdmin ? 'admin' : normalizedRole, isAdmin },
        getJwtSecret(),
        { expiresIn: '7d' }
      );

      const serializedUser = encodeURIComponent(JSON.stringify({
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        role: isAdmin ? 'admin' : normalizedRole,
        isAdmin,
        isSuperAdmin: normalizedRole === 'super_admin',
        isVerified: true,
        is_verified: true,
        isEmailVerified: true,
        emailVerified: true,
        ...(isAdmin ? { requiresOtp: false, otpRequired: false } : {}),
        onboardingCompleted: isAdmin || onboardingState.onboardingCompleted,
        onboarding_completed: isAdmin || onboardingState.onboardingCompleted,
        avatar_url: user.avatar_url || user.profile_picture_url || null,
        onboardingRoleSelected: onboardingState.roleSelected,
        onboardingCvUploaded: hasCv,
        onboardingProfileCompleted: hasProfile,
        auth_provider: user.auth_provider || 'google',
        googleNewUser: Boolean(user.googleNewUser),
        onboarding_step: isAdmin ? 'completed' : onboardingState.step,
        onboardingState,
      }));

      return res.redirect(
        `${clientUrl}/auth/callback?token=${token}&user=${serializedUser}`
      );
    } catch (error) {
      console.error('OAuth Callback Error:', error);
      return res.redirect(`${process.env.CLIENT_URL || 'http://localhost:5173'}/login?error=server_error`);
    }
  }
);

// ==========================================
// Verify the submitted OTP.
// ==========================================
router.post('/verify-otp', async (req, res) => {
  logOtpRequest(req);
  const { email, otp, role } = req.body;
  const enteredOtp = String(req.body.otp_code || req.body.otp || '').trim();
  const selectedRole = role === 'employer' || role === 'job_seeker' ? role : null;

  try {
    if (!email || !enteredOtp) {
      return res.status(400).json({ success: false, message: 'Email and OTP are required.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();

    if (!/^\d{6}$/.test(enteredOtp)) {
      return res.status(400).json({ success: false, message: 'OTP must be a 6-digit number.' });
    }

    const [userRows] = await db.query(
      `SELECT id, full_name, email, role, is_active, is_verified, phone,
              auth_provider, avatar_url, profile_picture_url,
              seeker_onboarded, employer_onboarded, last_active_role,
              last_active_page, last_state_payload
       FROM users WHERE email = ? LIMIT 1`,
      [cleanEmail]
    );
    if (!userRows || userRows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    const user = userRows[0];
    if (!user.is_active) {
      return res.status(403).json({ success: false, message: 'This account is inactive.' });
    }

    await verifyOtp({
      dbClient: db,
      email: cleanEmail,
      otpCode: enteredOtp,
      purpose: ['registration', 'email-verification'],
    });

    const effectiveRole = resolveEffectiveRole(user.role || selectedRole || 'job_seeker');
    const finalRole = ['admin', 'super_admin'].includes(effectiveRole)
      ? effectiveRole
      : selectedRole && selectedRole !== user.role
        ? selectedRole
        : effectiveRole;
    await db.execute("UPDATE users SET role = ?, is_verified = TRUE, auth_status = 'active' WHERE id = ?", [finalRole, user.id]);
    if (['admin', 'super_admin'].includes(finalRole)) {
      await db.execute("UPDATE users SET last_active_role = 'admin' WHERE id = ?", [user.id]);
      user.last_active_role = 'admin';
    }
    if (['employer', 'recruiter'].includes(String(finalRole).toLowerCase())) {
      try {
        await notifyAdminEvent('ADMIN_NEW_REGISTRATION', {
          userId: user.id,
        });
      } catch (telegramError) {
        console.error('Telegram employer registration alert failed:', telegramError.message);
      }
    }

    const onboardingState = await getOnboardingState(db, user.id);

    const hydratedUser = {
      ...user,
      role: finalRole,
      auth_provider: user.auth_provider || 'password',
      avatar_url: user.avatar_url || user.profile_picture_url || null,
      has_cv: onboardingState.cvCompleted,
      seeker_onboarded: finalRole === 'job_seeker' && onboardingState.isComplete,
      employer_onboarded: finalRole === 'employer' && onboardingState.isComplete,
      last_active_role: user.last_active_role || (
        ['admin', 'super_admin'].includes(finalRole) ? 'admin' : finalRole === 'employer' ? 'employer' : 'seeker'
      ),
      is_verified: true,
      isEmailVerified: true,
      isAdmin: finalRole === 'admin' || finalRole === 'super_admin',
      isSuperAdmin: finalRole === 'super_admin',
      onboarding_step: onboardingState.step,
      onboardingState,
    };

    const token = jwt.sign(
      {
        id: user.id,
        role: ['admin', 'super_admin'].includes(finalRole) ? 'admin' : finalRole,
        email: user.email,
        isAdmin: ['admin', 'super_admin'].includes(finalRole),
      },
      getJwtSecret(),
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      success: true,
      message: 'OTP verified successfully!',
      token,
      user: hydratedUser,
      requiresRoleSelection: !['admin', 'super_admin'].includes(finalRole) && !onboardingState.roleSelected,
      onboarding_step: onboardingState.step,
      onboardingState,
      redirect_to: onboardingState.route,
    });
  } catch (error) {
    console.error('❌ [OTP VERIFY ERROR]:', error);
    return res.status(error.status || 500).json({
      success: false,
      message: error.code?.startsWith('OTP_')
        ? error.message
        : 'Unable to verify the code. Please try again later.',
    });
  }
});

// ==========================================
// 5. RESEND OTP ROUTE
// ==========================================
const resendOtp = async (req, res) => {
  logOtpRequest(req);
  const { email, purpose = 'registration' } = req.body;

  if (!email) {
    return res.status(400).json({ success: false, message: 'Email is required.' });
  }

  try {
    const cleanEmail = String(email).trim().toLowerCase();
    const [users] = await db.query('SELECT id, role FROM users WHERE email = ? LIMIT 1', [cleanEmail]);
    if (users.length === 0) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }
    if (String(purpose).toLowerCase() === 'login'
      && ['admin', 'super_admin'].includes(resolveEffectiveRole(users[0].role))) {
      return res.status(400).json({
        success: false,
        requires_otp: false,
        requiresOtp: false,
        message: 'Admin accounts sign in with their password and do not use login OTP.',
      });
    }
    await issueOtp({ dbClient: db, email: cleanEmail, purpose });
    return res.status(200).json({
      success: true,
      delivery: { emailSent: true, smsSent: false },
      emailDelivered: true,
      message: 'A new OTP has been sent to your email.',
    });
  } catch (error) {
    console.error('❌ [OTP RESEND ERROR]:', error);
    if (error.code === 'OTP_RATE_LIMITED') {
      return res.status(429).json({ success: false, message: error.message });
    }
    return res.status(error.status || 500).json({
      success: false,
      message: error.code === 'OTP_EMAIL_DELIVERY_FAILED'
        ? error.message
        : 'Unable to resend the verification code. Please try again later.',
    });
  }
};

router.post(['/send-otp', '/resend-otp'], resendOtp);

// ==========================================
// 5. PASSWORD RESET FLOW
// ==========================================
router.post('/forgot-password', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
  }

  try {
    const [userRows] = await db.query('SELECT id, is_active FROM users WHERE email = ? LIMIT 1', [email]);

    if (!userRows || userRows.length === 0 || !userRows[0].is_active) {
      return res.status(200).json({
        success: true,
        message: 'If an account exists for this email, a verification code has been sent.'
      });
    }

    const user = userRows[0];
    await issueOtp({
      dbClient: db,
      email,
      purpose: 'password-reset',
    });

    return res.status(200).json({
      success: true,
      message: 'If an account exists for this email, a verification code has been sent.'
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(error.status || 500).json({
      success: false,
      message: error.code === 'OTP_EMAIL_DELIVERY_FAILED'
        ? error.message
        : 'Unable to send a reset code right now. Please try again later.',
    });
  }
});

router.post('/verify-reset-otp', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const otpCode = String(req.body?.otp || '').trim();

  if (!email || !otpCode || !/^\d{6}$/.test(otpCode)) {
    return res.status(400).json({ success: false, message: 'Please enter the valid 6-digit OTP code.' });
  }

  try {
    await verifyOtp({ dbClient: db, email, otpCode, purpose: 'password-reset' });

    const resetToken = jwt.sign(
      { email, purpose: 'password-reset' },
      getJwtSecret(),
      { expiresIn: '30m' }
    );

    return res.status(200).json({
      success: true,
      message: 'OTP verified successfully.',
      resetToken,
    });
  } catch (error) {
    console.error('Verify reset OTP error:', error);
    return res.status(error.status || 500).json({
      success: false,
      message: error.code?.startsWith('OTP_')
        ? error.message
        : 'Unable to verify the reset code.',
    });
  }
});

router.post('/reset-password', async (req, res) => {
  const { resetToken, newPassword, confirmPassword } = req.body || {};

  if (!resetToken) {
    return res.status(401).json({ success: false, message: 'Your reset session is invalid or expired.' });
  }

  if (!newPassword || !confirmPassword) {
    return res.status(400).json({ success: false, message: 'New password and confirmation are required.' });
  }

  if (newPassword !== confirmPassword) {
    return res.status(400).json({ success: false, message: 'Passwords do not match.' });
  }

  if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    return res.status(400).json({
      success: false,
      message: 'Password must be at least 8 characters and include uppercase, lowercase, and a number.'
    });
  }

  try {
    const decoded = jwt.verify(resetToken, getJwtSecret());

    if (!decoded || decoded.purpose !== 'password-reset' || !decoded.email) {
      return res.status(401).json({ success: false, message: 'Your reset session is invalid or expired.' });
    }

    const email = String(decoded.email).trim().toLowerCase();
    const [userRows] = await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);

    if (!userRows || userRows.length === 0) {
      return res.status(404).json({ success: false, message: 'No account found for this email.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE users SET password = ? WHERE email = ?', [hashedPassword, email]);
    await db.query('UPDATE otps SET is_used = 1 WHERE email = ? AND purpose = ?', [email, 'password-reset']);

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully.'
    });
  } catch (error) {
    console.error('Reset password error:', error);

    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Your reset session has expired. Please request a new code.' });
    }

    return res.status(500).json({ success: false, message: 'Unable to reset your password right now.' });
  }
});

// ==========================================
// Update a user's selected role.
// ==========================================
router.post(['/select-role', '/set-role'], async (req, res) => {
  const { userId, email, role: requestedRole, companyName } = req.body;

  let connection;
  try {
  if (!requestedRole || !['employer', 'job_seeker'].includes(requestedRole)) {
      return res.status(422).json({ success: false, message: 'Please select either Job Seeker or Employer.' });
    }
    if (!userId && !email) {
      return res.status(400).json({ success: false, message: 'User identifier is required.' });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    const [users] = await connection.execute(
      userId ? 'SELECT id, full_name, email, phone, role, is_verified, auth_provider, avatar_url, profile_picture_url, seeker_onboarded, employer_onboarded, last_active_role FROM users WHERE id = ? FOR UPDATE' : 'SELECT id, full_name, email, phone, role, is_verified, auth_provider, avatar_url, profile_picture_url, seeker_onboarded, employer_onboarded, last_active_role FROM users WHERE email = ? FOR UPDATE',
      [userId || String(email).trim().toLowerCase()]
    );
    if (users.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const targetUser = users[0];
    if (!targetUser.is_verified) {
      await connection.rollback();
      return res.status(403).json({ success: false, message: 'Please verify your email before selecting a role.' });
    }

    const existingRole = resolveEffectiveRole(targetUser.role);
    const role = ['admin', 'super_admin'].includes(existingRole)
      ? existingRole
      : resolveEffectiveRole(requestedRole);
    await connection.execute('UPDATE users SET role = ?, last_active_role = ? WHERE id = ?', [
      role,
      role === 'employer' ? 'employer' : role === 'job_seeker' ? 'seeker' : 'admin',
      targetUser.id,
    ]);

    if (role === 'employer') {
      await connection.execute(
        `INSERT INTO company_profiles (employer_id, company_name) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE company_name = VALUES(company_name)`,
        [targetUser.id, companyName?.trim() || 'Company']
      );
    } else if (role === 'job_seeker') {
      await connection.execute(
        'INSERT INTO job_seeker_profiles (user_id) VALUES (?) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)',
        [targetUser.id]
      );
    }

    await connection.execute(`
      INSERT INTO user_activity_log
        (user_id, activity_type, description, details, ip_address, user_agent)
      VALUES (?, 'role_selected', ?, ?, ?, ?)
    `, [targetUser.id, `User selected ${role.replaceAll('_', ' ')} role`, JSON.stringify({ recordId: targetUser.id, oldValues: { role: targetUser.role }, newValues: { role }, ipAddress: req.ip, userAgent: req.get('user-agent') }), req.ip, req.get('user-agent')]).catch((error) => console.warn('Role selection audit log skipped:', error.message));

    const onboardingState = await getOnboardingState(connection, targetUser.id);
    if (role === 'job_seeker') {
      await connection.execute(
        `UPDATE job_seeker_profiles
         SET onboarding_step = ?, onboarding_step_completed = ?
         WHERE user_id = ?`,
        [
          onboardingState.databaseStep,
          onboardingState.profileCompleted
            ? 'completed'
            : onboardingState.step === 'cv_upload' ? 'cv_upload' : 'manual_profile',
          targetUser.id,
        ],
      );
    } else if (role === 'employer') {
      await connection.execute(
        'UPDATE company_profiles SET onboarding_step = ? WHERE employer_id = ?',
        [onboardingState.databaseStep, targetUser.id],
      );
    }
    await connection.execute(
      `UPDATE users
       SET onboarding_step = ?, onboarding_completed = ?, is_profile_complete = ?,
           onboarding_step_completed = ?,
           seeker_onboarded = ?, employer_onboarded = ?
       WHERE id = ?`,
      [
        onboardingState.databaseStep,
        onboardingState.isComplete,
        role === 'job_seeker' && onboardingState.profileCompleted,
        onboardingState.profileCompleted
          ? 'completed'
          : onboardingState.step === 'cv_upload' ? 'cv_upload' : 'manual_profile',
        role === 'job_seeker' && onboardingState.isComplete,
        role === 'employer' && onboardingState.isComplete,
        targetUser.id,
      ],
    );
    const hasCv = onboardingState.cvCompleted;
    const seekerOnboarded = role === 'job_seeker' && onboardingState.isComplete;
    const employerOnboarded = role === 'employer' && onboardingState.isComplete;

    await connection.commit();

    const token = jwt.sign(
      {
        id: targetUser.id,
        role: ['admin', 'super_admin'].includes(role) ? 'admin' : role,
        email: targetUser.email,
        isAdmin: ['admin', 'super_admin'].includes(role),
      },
      getJwtSecret(),
      { expiresIn: '7d' }
    );

    res.status(200).json({
      success: true, 
      message: 'Role updated successfully.',
      user: {
        id: targetUser.id,
        fullName: targetUser.full_name,
        full_name: targetUser.full_name,
        email: targetUser.email,
        role,
        is_verified: Boolean(targetUser.is_verified),
        phone: targetUser.phone || null,
        auth_provider: targetUser.auth_provider || 'password',
        avatar_url: targetUser.avatar_url || targetUser.profile_picture_url || null,
        has_cv: hasCv,
        seeker_onboarded: seekerOnboarded,
        employer_onboarded: employerOnboarded,
        onboarding_step: onboardingState.step,
        onboardingState,
        last_active_role: role === 'employer' ? 'employer' : role === 'job_seeker' ? 'seeker' : 'admin',
        isAdmin: role === 'admin' || role === 'super_admin',
        isSuperAdmin: role === 'super_admin',
      },
      token,
      redirect_to: onboardingState.route,
      onboarding_step: onboardingState.step,
      onboardingState,
    });

  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Set Role Error:', error);
    res.status(500).json({ success: false, message: 'Unable to save role selection.' });
  } finally {
    if (connection) connection.release();
  }
});

module.exports = router;