const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const userModel = require('../models/userModel');
const db = require('../config/db');
const { getJwtSecret } = require('../config/jwt');

function tokenFor(user) {
  return jwt.sign({ id: user.id, email: user.email, role: user.role }, getJwtSecret(), { expiresIn: '7d' });
}

async function register(req, res) {
  const { fullName, email, password, role } = req.body;
  if (!fullName || !email || !password) return res.status(400).json({ success: false, message: 'fullName, email, and password are required.' });
  try {
    const normalizedEmail = email.trim().toLowerCase();
    if (await userModel.findByEmail(normalizedEmail)) {
      return res.status(409).json({
        success: false,
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'You are already registered with this email. Please log in to continue.',
      });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await userModel.createUser({ fullName: fullName.trim(), email: normalizedEmail, password: passwordHash, role: role === 'employer' ? 'employer' : 'job_seeker' });
    return res.status(201).json({ success: true, user, token: tokenFor(user) });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to create account.' });
  }
}

async function login(req, res) {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ success: false, message: 'Email and password are required.' });
  try {
    const user = await userModel.findByEmail(email.trim().toLowerCase());
    if (!user) {
      return res.status(404).json({
        success: false,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'No account is registered with this email yet. Please sign up first.',
      });
    }
    if (!user.password || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ success: false, message: 'Incorrect password. Please try again.' });
    }
    if (['admin', 'super_admin'].includes(user.role)) {
      await db.execute("UPDATE users SET last_active_role = 'admin' WHERE id = ?", [user.id]);
      user.last_active_role = 'admin';
    }
    const { password: ignoredPassword, ...safeUser } = user;
    return res.json({ success: true, user: safeUser, token: tokenFor(user) });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to sign in.' });
  }
}

module.exports = { register, login };
