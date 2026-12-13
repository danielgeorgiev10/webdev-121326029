const express = require('express');
const router = express.Router();
const authService = require('../services/authService');

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const session = await authService.login(email, password);

    res.cookie('sessionId', session.id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      expires: new Date(session.expires_at)
    });

    return res.status(200).json({ success: true });
  } catch (err) {
    if (err.code === 'INVALID_CREDENTIALS') {
      return res.status(401).json({ error: err.message });
    }
    return next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const sessionId = req.cookies?.sessionId;
    await authService.logout(sessionId);
    res.clearCookie('sessionId');
    return res.sendStatus(204);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
