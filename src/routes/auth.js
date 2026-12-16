const express = require('express');
const router = express.Router();
const authService = require('../services/authService');
const googleOAuthService = require('../services/googleOAuthService');
const { requireAuth } = require('../middleware/auth');

const GOOGLE_COOKIE_PATH = '/api/auth/google';
const GOOGLE_COOKIE_MAX_AGE = 10 * 60 * 1000;

function googleCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: GOOGLE_COOKIE_PATH,
    maxAge: GOOGLE_COOKIE_MAX_AGE
  };
}

function setSessionCookie(res, session) {
  res.cookie('sessionId', session.id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    expires: new Date(session.expires_at)
  });
}

function clearGoogleCookies(res) {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: GOOGLE_COOKIE_PATH
  };
  res.clearCookie('googleOAuthState', options);
  res.clearCookie('googleOAuthVerifier', options);
}

function callbackTarget(mode, result) {
  const page = mode === 'link' ? '/account.html' : '/login.html';
  return result ? `${page}?google=${encodeURIComponent(result)}` : page;
}

function oauthFailureResult(error) {
  if (error.code === 'GOOGLE_OAUTH_NOT_CONFIGURED') return 'unavailable';
  if (error.code === 'GOOGLE_ACCOUNT_NOT_LINKED') return 'not-linked';
  if (error.code === 'GOOGLE_ACCOUNT_ALREADY_LINKED') return 'already-linked';
  if (error.code === 'INVALID_OAUTH_STATE' || error.code === 'INVALID_OAUTH_CALLBACK') {
    return 'invalid';
  }
  if (error.code && error.code.startsWith('GOOGLE_')) return 'failed';
  return null;
}

function startGoogleOAuth(mode, userId, res, next) {
  try {
    const request = googleOAuthService.createAuthorizationRequest(mode, userId);
    const options = googleCookieOptions();
    res.cookie('googleOAuthState', request.stateCookie, options);
    res.cookie('googleOAuthVerifier', request.verifierCookie, options);
    return res.redirect(request.authorizationUrl);
  } catch (error) {
    const result = oauthFailureResult(error);
    if (result) {
      return res.redirect(callbackTarget(mode, result));
    }
    return next(error);
  }
}

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const session = await authService.login(email, password);

    setSessionCookie(res, session);

    return res.status(200).json({ success: true });
  } catch (err) {
    if (err.code === 'INVALID_CREDENTIALS') {
      return res.status(401).json({ error: err.message });
    }
    return next(err);
  }
});

router.get('/google', (req, res, next) => startGoogleOAuth('login', null, res, next));

router.get('/google/link', requireAuth, (req, res, next) => (
  startGoogleOAuth('link', req.user.user_id, res, next)
));

router.get('/google/status', requireAuth, async (req, res, next) => {
  try {
    const linked = await authService.isGoogleAccountLinked(req.user.user_id);
    return res.status(200).json({ linked });
  } catch (error) {
    return next(error);
  }
});

router.get('/google/callback', async (req, res, next) => {
  let flow;
  const stateCookie = req.cookies?.googleOAuthState;
  const verifierCookie = req.cookies?.googleOAuthVerifier;
  clearGoogleCookies(res);

  try {
    flow = googleOAuthService.verifyState(req.query.state, stateCookie);

    if (req.query.error) {
      return res.redirect(callbackTarget(flow.mode, 'cancelled'));
    }

    if (typeof req.query.code !== 'string') {
      const error = new Error('Google sign-in could not be completed.');
      error.code = 'INVALID_OAUTH_CALLBACK';
      throw error;
    }

    if (flow.mode === 'link') {
      const session = await authService.authorize(req.cookies?.sessionId);
      if (!session || session.user_id !== flow.userId) {
        return res.redirect('/login.html?google=reauthenticate');
      }
    }

    const identity = await googleOAuthService.getGoogleIdentity(
      req.query.code,
      verifierCookie
    );

    if (flow.mode === 'link') {
      await authService.linkGoogleAccount(flow.userId, identity.sub);
      return res.redirect(callbackTarget('link', 'linked'));
    }

    const session = await authService.loginWithGoogle(identity.sub);
    setSessionCookie(res, session);
    return res.redirect('/meetings.html');
  } catch (error) {
    const result = oauthFailureResult(error);
    if (result) {
      return res.redirect(callbackTarget(flow?.mode, result));
    }
    return next(error);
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
