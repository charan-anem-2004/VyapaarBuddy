const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Utility to generate token and return user
const createTokenAndSend = (user, res) => {
  const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '1d' });
  res.json({
    token,
    user: {
      name: user.name,
      email: user.email,
      _id: user._id
    }
  });
};

// — Register
router.post('/register', async (req, res) => {
  const { name, password } = req.body;
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  try {
    if (!name || !name.trim() || !email || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ msg: 'Name, a valid email and a password of at least 6 characters are required' });
    }
    if (await User.findOne({ email }).collation({ locale: 'en', strength: 2 })) {
      return res.status(400).json({ msg: 'Email already in use' });
    }
    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hash });
    createTokenAndSend(user, res);
  } catch (err) {
    res.status(500).json({ msg: 'Server error' });
  }
});

// — Login
router.post('/login', async (req, res) => {
  const password = req.body.password;
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  try {
    if (!email || typeof password !== 'string') {
      return res.status(400).json({ msg: 'Invalid credentials' });
    }
    const user = await User.findOne({ email }).collation({ locale: 'en', strength: 2 });
    if (!user || !user.password) {
      return res.status(400).json({ msg: 'Invalid credentials' });
    }
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(400).json({ msg: 'Invalid credentials' });

    createTokenAndSend(user, res);
  } catch (err) {
    res.status(500).json({ msg: 'Server error' });
  }
});

// — Google Login
router.post('/google-login', async (req, res) => {
  const { token: idToken } = req.body;
  try {
    const ticket = await client.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload();
    const { name, sub: googleId } = payload;
    const email = (payload.email || '').toLowerCase();

    if (!email || !payload.email_verified) {
      return res.status(400).json({ msg: 'Google account email is not verified' });
    }

    let user = await User.findOne({ email }).collation({ locale: 'en', strength: 2 });
    if (!user) {
      user = await User.create({ name, email, googleId });
    } else if (!user.googleId) {
      user.googleId = googleId;
      await user.save();
    }

    createTokenAndSend(user, res);
  } catch (err) {
    console.error("Google Auth Error:", err);
    res.status(400).json({ msg: 'Google authentication failed' });
  }
});

// — Get Current User
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password -googleId');
    res.json(user);
  } catch {
    res.status(500).json({ msg: 'Server error' });
  }
});

module.exports = router;
