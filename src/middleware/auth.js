
const authService = require('../services/authService');

async function requireAuth(req, res, next) {
  try {
    const sessionId = req.cookies?.sessionId;
    const session = await authService.authorize(sessionId);

    if (!session) {
      if (req.originalUrl.startsWith('/api/')) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      return res.redirect('/login.html');
    }

    req.user = session;
    next();
  } catch (err) {
    if (req.originalUrl.startsWith('/api/')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    return res.redirect('/login.html');
  }
}

module.exports = {
  requireAuth
};
