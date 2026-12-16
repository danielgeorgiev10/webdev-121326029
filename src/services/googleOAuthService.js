const crypto = require('node:crypto');

const STATE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10000;
const GOOGLE_AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';

function oauthError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function getConfig() {
  const {
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    GOOGLE_REDIRECT_URI: redirectUri,
    SESSION_SECRET: sessionSecret
  } = process.env;

  if (!clientId || !clientSecret || !redirectUri || !sessionSecret) {
    throw oauthError(
      'GOOGLE_OAUTH_NOT_CONFIGURED',
      'Google sign-in is not configured.'
    );
  }

  let parsedRedirectUri;
  try {
    parsedRedirectUri = new URL(redirectUri);
  } catch {
    throw oauthError(
      'GOOGLE_OAUTH_NOT_CONFIGURED',
      'Google sign-in is not configured.'
    );
  }

  if (
    !['http:', 'https:'].includes(parsedRedirectUri.protocol)
    || (process.env.NODE_ENV === 'production' && parsedRedirectUri.protocol !== 'https:')
  ) {
    throw oauthError(
      'GOOGLE_OAUTH_NOT_CONFIGURED',
      'Google sign-in is not configured.'
    );
  }

  return { clientId, clientSecret, redirectUri, sessionSecret };
}

function createAuthorizationRequest(mode, userId) {
  if (mode !== 'login' && mode !== 'link') {
    throw new TypeError('Invalid Google OAuth mode.');
  }
  if (mode === 'link' && !userId) {
    throw new TypeError('A signed-in user is required to link Google.');
  }

  const { clientId, redirectUri, sessionSecret } = getConfig();
  const nonce = crypto.randomBytes(32).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const payload = {
    mode,
    nonce,
    expiresAt: Date.now() + STATE_TTL_MS
  };
  if (mode === 'link') {
    payload.userId = userId;
  }

  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', sessionSecret)
    .update(encodedPayload)
    .digest('base64url');
  const state = `${encodedPayload}.${signature}`;

  const authorizationUrl = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
  authorizationUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  }).toString();

  return {
    authorizationUrl: authorizationUrl.toString(),
    stateCookie: nonce,
    verifierCookie: codeVerifier
  };
}

function verifyState(state, stateCookie) {
  if (typeof state !== 'string' || typeof stateCookie !== 'string') {
    throw oauthError('INVALID_OAUTH_STATE', 'Google sign-in could not be verified.');
  }

  const separator = state.indexOf('.');
  if (separator <= 0 || separator === state.length - 1) {
    throw oauthError('INVALID_OAUTH_STATE', 'Google sign-in could not be verified.');
  }

  const encodedPayload = state.slice(0, separator);
  const receivedSignature = state.slice(separator + 1);
  const { sessionSecret } = getConfig();
  const expectedSignature = crypto
    .createHmac('sha256', sessionSecret)
    .update(encodedPayload)
    .digest();
  const providedSignature = Buffer.from(receivedSignature, 'base64url');

  if (
    providedSignature.length !== expectedSignature.length
    || !crypto.timingSafeEqual(providedSignature, expectedSignature)
  ) {
    throw oauthError('INVALID_OAUTH_STATE', 'Google sign-in could not be verified.');
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    throw oauthError('INVALID_OAUTH_STATE', 'Google sign-in could not be verified.');
  }

  if (!payload || typeof payload !== 'object') {
    throw oauthError('INVALID_OAUTH_STATE', 'Google sign-in could not be verified.');
  }

  const stateCookieBuffer = Buffer.from(stateCookie);
  const nonceBuffer = typeof payload.nonce === 'string'
    ? Buffer.from(payload.nonce)
    : Buffer.alloc(0);
  const nonceMatches = typeof payload.nonce === 'string'
    && payload.nonce.length > 0
    && stateCookieBuffer.length === nonceBuffer.length
    && crypto.timingSafeEqual(stateCookieBuffer, nonceBuffer);
  if (
    !nonceMatches
    || !Number.isFinite(payload.expiresAt)
    || payload.expiresAt <= Date.now()
    || (payload.mode !== 'login' && payload.mode !== 'link')
    || (payload.mode === 'link' && typeof payload.userId !== 'string')
  ) {
    throw oauthError('INVALID_OAUTH_STATE', 'Google sign-in could not be verified.');
  }

  return payload;
}

async function requestJson(url, options, providerErrorCode) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (error) {
    const isTimeout = error && (
      error.name === 'TimeoutError' || error.name === 'AbortError'
    );
    throw oauthError(
      isTimeout ? 'GOOGLE_PROVIDER_TIMEOUT' : 'GOOGLE_PROVIDER_UNAVAILABLE',
      isTimeout
        ? 'Google sign-in timed out.'
        : 'Google sign-in is temporarily unavailable.'
    );
  }

  if (!response.ok) {
    throw oauthError(providerErrorCode, 'Google sign-in was not accepted.');
  }

  try {
    return await response.json();
  } catch {
    throw oauthError('GOOGLE_INVALID_RESPONSE', 'Google returned an invalid response.');
  }
}

async function getGoogleIdentity(code, codeVerifier) {
  if (typeof code !== 'string' || !code || typeof codeVerifier !== 'string' || !codeVerifier) {
    throw oauthError('INVALID_OAUTH_CALLBACK', 'Google sign-in could not be completed.');
  }

  const { clientId, clientSecret, redirectUri } = getConfig();
  const tokenResponse = await requestJson(
    GOOGLE_TOKEN_ENDPOINT,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier
      })
    },
    'GOOGLE_TOKEN_EXCHANGE_FAILED'
  );

  if (
    !tokenResponse
    || typeof tokenResponse.access_token !== 'string'
    || !tokenResponse.access_token
  ) {
    throw oauthError('GOOGLE_INVALID_RESPONSE', 'Google returned an invalid response.');
  }

  const identity = await requestJson(
    GOOGLE_USERINFO_ENDPOINT,
    {
      headers: { Authorization: `Bearer ${tokenResponse.access_token}` }
    },
    'GOOGLE_USERINFO_FAILED'
  );

  if (
    !identity
    || typeof identity.sub !== 'string'
    || identity.sub.length === 0
    || identity.sub.length > 255
  ) {
    throw oauthError('GOOGLE_INVALID_RESPONSE', 'Google returned an invalid response.');
  }

  return { sub: identity.sub };
}

module.exports = {
  createAuthorizationRequest,
  verifyState,
  getGoogleIdentity
};
