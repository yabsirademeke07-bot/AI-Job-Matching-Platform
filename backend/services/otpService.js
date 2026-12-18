const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { sendEmailOtp } = require('./notificationService');

const MAX_OTP_REQUESTS_PER_HOUR = 5;
const MAX_OTP_ATTEMPTS = 4;
const OTP_EXPIRY_MINUTES = 3;
const ALLOWED_PURPOSES = new Set(['registration', 'login', 'password-reset', 'email-verification']);

const createOtp = () => crypto.randomInt(100000, 1000000).toString();

const createOtpError = (code, message, status = 400) => {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  return error;
};

const deliverOtpEmail = async (email, otpCode) => {
  try {
    await sendEmailOtp(email, otpCode);
  } catch (smtpError) {
    console.error('OTP verification email delivery failed:', {
      code: smtpError.code,
      message: smtpError.message,
      responseCode: smtpError.responseCode,
      command: smtpError.command,
    });
    const message = smtpError.code === 'SMTP_CONFIG_MISSING'
      ? 'Email delivery is not configured. Set EMAIL_USER and EMAIL_APP_PASSWORD in backend/.env, then restart the backend.'
      : smtpError.code === 'EAUTH'
        ? 'The email provider rejected SMTP authentication. Check EMAIL_USER and your Google App Password in backend/.env.'
        : 'The verification email could not be sent. Check the SMTP settings and backend logs, then try again.';
    throw createOtpError(
      'OTP_EMAIL_DELIVERY_FAILED',
      message,
      502
    );
  }
};

const issueOtp = async ({ dbClient, email, purpose = 'registration', expiresInMinutes = OTP_EXPIRY_MINUTES }) => {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('Email is required to generate OTP.');
  if (!ALLOWED_PURPOSES.has(purpose)) throw new Error('Invalid OTP purpose.');

  const safeExpiryMinutes = Number.isInteger(expiresInMinutes) && expiresInMinutes > 0
    ? expiresInMinutes
    : OTP_EXPIRY_MINUTES;
  const ownsConnection = typeof dbClient.getConnection === 'function';
  const client = ownsConnection ? await dbClient.getConnection() : dbClient;
  let transactionStarted = false;
  let otp;
  let otpHash;
  let otpId;
  let expiresAt;

  try {
    if (ownsConnection) {
      await client.beginTransaction();
      transactionStarted = true;
    }

    const [recentRows] = await client.execute(
      `SELECT COUNT(*) AS request_count
       FROM otps
       WHERE email = ? AND purpose = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)`,
      [cleanEmail, purpose]
    );
    if (Number(recentRows[0]?.request_count || 0) >= MAX_OTP_REQUESTS_PER_HOUR) {
      throw createOtpError('OTP_RATE_LIMITED', 'Too many verification code requests. Please try again later.', 429);
    }

    otp = createOtp();
    otpHash = await bcrypt.hash(otp, 10);
    expiresAt = new Date(Date.now() + safeExpiryMinutes * 60 * 1000);

    await client.execute(
      'UPDATE otps SET is_used = 1 WHERE email = ? AND purpose = ? AND is_used = 0',
      [cleanEmail, purpose]
    );
    const [insertResult] = await client.execute(
      `INSERT INTO otps (email, otp_code, purpose, is_used, attempts, expires_at, created_at)
       VALUES (?, ?, ?, 1, 0, ?, NOW())`,
      [cleanEmail, otpHash, purpose, expiresAt]
    );
    if (!insertResult.insertId) throw new Error('Unable to save the verification code.');
    otpId = insertResult.insertId;

    const [savedRows] = await client.execute(
      `SELECT email, otp_code, is_used, expires_at
       FROM otps WHERE id = ? LIMIT 1`,
      [otpId]
    );
    const savedOtp = savedRows[0];
    if (
      !savedOtp
      || String(savedOtp.email).trim().toLowerCase() !== cleanEmail
      || Number(savedOtp.is_used) !== 1
      || !Number.isFinite(new Date(savedOtp.expires_at).getTime())
      || new Date(savedOtp.expires_at).getTime() <= Date.now()
      || !(await bcrypt.compare(otp, String(savedOtp.otp_code)))
    ) {
      throw new Error('Unable to confirm the saved verification code.');
    }

    if (ownsConnection) {
      await client.commit();
      transactionStarted = false;
    }
  } catch (error) {
    if (ownsConnection && transactionStarted) {
      try {
        await client.rollback();
      } catch (rollbackError) {
        console.error('OTP database transaction rollback failed:', rollbackError);
      }
    }
    throw error;
  } finally {
    if (ownsConnection) client.release();
  }

  try {
    await deliverOtpEmail(cleanEmail, otp);
    const [activationResult] = await dbClient.execute(
      'UPDATE otps SET is_used = 0 WHERE id = ? AND is_used = 1 AND expires_at > NOW()',
      [otpId]
    );
    if (activationResult.affectedRows !== 1) {
      throw createOtpError(
        'OTP_ACTIVATION_FAILED',
        'The verification code could not be activated. Please request a new code.',
        500
      );
    }
  } catch (error) {
    try {
      await dbClient.execute('UPDATE otps SET is_used = 1 WHERE id = ?', [otpId]);
    } catch (invalidateError) {
      console.error('Unable to invalidate undelivered OTP:', invalidateError);
    }
    throw error;
  }

  return { otpId, expiresAt, delivery: { email: true, emailError: null, sms: false } };
};

const verifyOtp = async ({ dbClient, email, otpCode, purpose }) => {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanOtp = String(otpCode || '').trim();
  const purposes = Array.isArray(purpose) ? purpose : [purpose];
  if (!cleanEmail || !/^\d{6}$/.test(cleanOtp) || !purposes.length || purposes.some((item) => !ALLOWED_PURPOSES.has(item))) {
    throw createOtpError('OTP_INVALID_INPUT', 'Please enter a valid 6-digit verification code.');
  }

  const ownsConnection = typeof dbClient.getConnection === 'function';
  const client = ownsConnection ? await dbClient.getConnection() : dbClient;
  let transactionStarted = false;

  try {
    if (ownsConnection) {
      await client.beginTransaction();
      transactionStarted = true;
    }

    const placeholders = purposes.map(() => '?').join(', ');
    const [rows] = await client.execute(
      `SELECT id, otp_code, attempts, expires_at
       FROM otps
       WHERE email = ? AND purpose IN (${placeholders}) AND is_used = 0
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [cleanEmail, ...purposes]
    );
    const otpRecord = rows[0];
    if (!otpRecord) {
      throw createOtpError('OTP_NOT_FOUND', 'No active verification code found. Please request a new one.');
    }

    const expiryTime = new Date(otpRecord.expires_at).getTime();
    if (!Number.isFinite(expiryTime) || expiryTime <= Date.now()) {
      await client.execute('UPDATE otps SET is_used = 1 WHERE id = ?', [otpRecord.id]);
      if (ownsConnection) {
        await client.commit();
        transactionStarted = false;
      }
      throw createOtpError('OTP_EXPIRED', 'This verification code has expired. Please request a new one.');
    }

    const attempts = Number(otpRecord.attempts || 0);
    if (attempts >= MAX_OTP_ATTEMPTS) {
      throw createOtpError('OTP_ATTEMPTS_EXCEEDED', 'Too many incorrect attempts. Please request a new code later.', 429);
    }

    const storedHash = String(otpRecord.otp_code || '');
    const matches = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(storedHash)
      && await bcrypt.compare(cleanOtp, storedHash);
    if (!matches) {
      const nextAttempts = attempts + 1;
      await client.execute('UPDATE otps SET attempts = ? WHERE id = ?', [nextAttempts, otpRecord.id]);
      if (ownsConnection) {
        await client.commit();
        transactionStarted = false;
      }
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
      throw createOtpError(
        remaining ? 'OTP_INVALID' : 'OTP_ATTEMPTS_EXCEEDED',
        remaining
          ? `Invalid verification code. You have ${remaining} attempt(s) remaining.`
          : 'Too many incorrect attempts. Please request a new code later.',
        remaining ? 400 : 429
      );
    }

    const [updateResult] = await client.execute(
      `UPDATE otps SET is_used = 1
       WHERE id = ? AND is_used = 0 AND expires_at > NOW()`,
      [otpRecord.id]
    );
    if (updateResult.affectedRows !== 1) {
      throw createOtpError('OTP_EXPIRED', 'This verification code has expired. Please request a new one.');
    }

    if (ownsConnection) {
      await client.commit();
      transactionStarted = false;
    }
    return { id: otpRecord.id, email: cleanEmail };
  } catch (error) {
    if (ownsConnection && transactionStarted) {
      try {
        await client.rollback();
      } catch (rollbackError) {
        console.error('OTP verification transaction rollback failed:', rollbackError);
      }
    }
    throw error;
  } finally {
    if (ownsConnection) client.release();
  }
};

module.exports = { issueOtp, verifyOtp };
