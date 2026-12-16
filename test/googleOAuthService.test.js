const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const googleOAuthService = require('../src/services/googleOAuthService');

const config = {
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback',
  SESSION_SECRET: 'test-session-secret',
  NODE_ENV: 'test'
};

async function withEnv(values, run) {
  const keys = new Set([...Object.keys(config), ...Object.keys(values)]);
  const originals = new Map([...keys].map((key) => [key, process.env[key]]));
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      if (values[key] === null) delete process.env[key];
      else process.env[key] = values[key];
    } else {
      process.env[key] = config[key];
    }
  }
  try {
    await run();
  } finally {
    for (const [key, value] of originals) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function signedState(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', config.SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function response(body, ok = true) {
  return {
    ok,
    json: async () => body
  };
}

test('Google OAuth creates a server-side authorization URL with PKCE and signed state', async () => {
  await withEnv({}, async () => {
    const request = googleOAuthService.createAuthorizationRequest('link', 'user-1');
    const url = new URL(request.authorizationUrl);
    const flow = googleOAuthService.verifyState(
      url.searchParams.get('state'),
      request.stateCookie
    );

    assert.strictEqual(url.origin, 'https://accounts.google.com');
    assert.strictEqual(url.searchParams.get('client_id'), config.GOOGLE_CLIENT_ID);
    assert.strictEqual(url.searchParams.get('redirect_uri'), config.GOOGLE_REDIRECT_URI);
    assert.strictEqual(url.searchParams.get('scope'), 'openid');
    assert.strictEqual(url.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(url.searchParams.get('code_challenge'));
    assert.strictEqual(flow.mode, 'link');
    assert.strictEqual(flow.userId, 'user-1');
    assert.ok(request.verifierCookie);
  });
});

test('Google OAuth creates a login flow without a linked user id', async () => {
  await withEnv({}, async () => {
    const request = googleOAuthService.createAuthorizationRequest('login');
    const flow = googleOAuthService.verifyState(
      new URL(request.authorizationUrl).searchParams.get('state'),
      request.stateCookie
    );

    assert.strictEqual(flow.mode, 'login');
    assert.strictEqual(flow.userId, undefined);
  });
});

test('Google OAuth rejects invalid modes and missing link users', async () => {
  await withEnv({}, async () => {
    assert.throws(
      () => googleOAuthService.createAuthorizationRequest('unknown'),
      TypeError
    );
    assert.throws(
      () => googleOAuthService.createAuthorizationRequest('link'),
      TypeError
    );
  });
});

test('Google OAuth requires configuration and a secure production callback URL', async () => {
  await withEnv({ GOOGLE_CLIENT_ID: null }, async () => {
    assert.throws(
      () => googleOAuthService.createAuthorizationRequest('login'),
      (error) => error.code === 'GOOGLE_OAUTH_NOT_CONFIGURED'
    );
  });
  await withEnv({
    GOOGLE_REDIRECT_URI: 'http://example.com/callback',
    NODE_ENV: 'production'
  }, async () => {
    assert.throws(
      () => googleOAuthService.createAuthorizationRequest('login'),
      (error) => error.code === 'GOOGLE_OAUTH_NOT_CONFIGURED'
    );
  });
  await withEnv({ GOOGLE_REDIRECT_URI: 'not-a-url' }, async () => {
    assert.throws(
      () => googleOAuthService.createAuthorizationRequest('login'),
      (error) => error.code === 'GOOGLE_OAUTH_NOT_CONFIGURED'
    );
  });
});

test('Google OAuth rejects malformed, modified, expired, and mismatched state', async () => {
  await withEnv({}, async () => {
    const request = googleOAuthService.createAuthorizationRequest('login');
    const state = new URL(request.authorizationUrl).searchParams.get('state');
    const invalidState = (value, cookie) => assert.throws(
      () => googleOAuthService.verifyState(value, cookie),
      (error) => error.code === 'INVALID_OAUTH_STATE'
    );

    invalidState(undefined, request.stateCookie);
    invalidState('bad-state', request.stateCookie);
    const signatureStart = state.indexOf('.') + 1;
    const firstSignatureCharacter = state[signatureStart] === 'A' ? 'B' : 'A';
    invalidState(
      `${state.slice(0, signatureStart)}${firstSignatureCharacter}${state.slice(signatureStart + 1)}`,
      request.stateCookie
    );
    invalidState(state, 'different-nonce');
    invalidState(state, '😀'.repeat(21) + 'x');
    invalidState(
      signedState({ mode: 'login', nonce: 'nonce', expiresAt: Date.now() - 1 }),
      'nonce'
    );
    invalidState(
      signedState({ mode: 'other', nonce: 'nonce', expiresAt: Date.now() + 1000 }),
      'nonce'
    );
    invalidState(
      signedState({ mode: 'link', nonce: 'nonce', expiresAt: Date.now() + 1000 }),
      'nonce'
    );
    invalidState(
      `${Buffer.from('{').toString('base64url')}.${crypto
        .createHmac('sha256', config.SESSION_SECRET)
        .update(Buffer.from('{').toString('base64url'))
        .digest('base64url')}`,
      'nonce'
    );
    invalidState(
      signedState({ mode: 'login', nonce: 'nonce', expiresAt: 'later' }),
      'nonce'
    );
    invalidState(signedState(null), 'nonce');
    invalidState(
      signedState({ mode: 'login', nonce: 123, expiresAt: Date.now() + 1000 }),
      'nonce'
    );
  });
});

test('Google OAuth exchanges a code and returns only the Google subject', async () => {
  await withEnv({}, async () => {
    const originalFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options) => {
      calls.push({ url, options });
      if (url === 'https://oauth2.googleapis.com/token') {
        return response({ access_token: 'temporary-access-token' });
      }
      return response({ sub: 'google-subject-1' });
    };

    try {
      assert.deepStrictEqual(
        await googleOAuthService.getGoogleIdentity('authorization-code', 'pkce-verifier'),
        { sub: 'google-subject-1' }
      );
      assert.strictEqual(calls.length, 2);
      assert.strictEqual(calls[0].options.method, 'POST');
      assert.match(calls[0].options.body.toString(), /client_secret=test-client-secret/);
      assert.strictEqual(
        calls[1].options.headers.Authorization,
        'Bearer temporary-access-token'
      );
      assert.ok(calls.every((call) => call.options.signal instanceof AbortSignal));
    } finally {
      global.fetch = originalFetch;
    }
  });
});

test('Google OAuth rejects missing callback values and invalid provider responses', async () => {
  await withEnv({}, async () => {
    await assert.rejects(
      googleOAuthService.getGoogleIdentity('', 'verifier'),
      (error) => error.code === 'INVALID_OAUTH_CALLBACK'
    );

    const originalFetch = global.fetch;
    try {
      global.fetch = async () => response({});
      await assert.rejects(
        googleOAuthService.getGoogleIdentity('code', 'verifier'),
        (error) => error.code === 'GOOGLE_INVALID_RESPONSE'
      );

      global.fetch = async (url) => (
        url === 'https://oauth2.googleapis.com/token'
          ? response({ access_token: 'token' })
          : response(null)
      );
      await assert.rejects(
        googleOAuthService.getGoogleIdentity('code', 'verifier'),
        (error) => error.code === 'GOOGLE_INVALID_RESPONSE'
      );

      global.fetch = async (url) => (
        url === 'https://oauth2.googleapis.com/token'
          ? response({ access_token: 'token' })
          : response({ sub: '' })
      );
      await assert.rejects(
        googleOAuthService.getGoogleIdentity('code', 'verifier'),
        (error) => error.code === 'GOOGLE_INVALID_RESPONSE'
      );

      global.fetch = async (url) => (
        url === 'https://oauth2.googleapis.com/token'
          ? response({ access_token: 'token' })
          : response({ sub: 'x'.repeat(256) })
      );
      await assert.rejects(
        googleOAuthService.getGoogleIdentity('code', 'verifier'),
        (error) => error.code === 'GOOGLE_INVALID_RESPONSE'
      );
    } finally {
      global.fetch = originalFetch;
    }
  });
});

test('Google OAuth reports provider HTTP, network, timeout, and response errors safely', async () => {
  await withEnv({}, async () => {
    const originalFetch = global.fetch;
    try {
      global.fetch = async () => response({}, false);
      await assert.rejects(
        googleOAuthService.getGoogleIdentity('code', 'verifier'),
        (error) => error.code === 'GOOGLE_TOKEN_EXCHANGE_FAILED'
      );

      global.fetch = async () => {
        throw new Error('network details must not be exposed');
      };
      await assert.rejects(
        googleOAuthService.getGoogleIdentity('code', 'verifier'),
        (error) => error.code === 'GOOGLE_PROVIDER_UNAVAILABLE'
          && !error.message.includes('network details')
      );

      global.fetch = async () => {
        const error = new Error('timeout');
        error.name = 'TimeoutError';
        throw error;
      };
      await assert.rejects(
        googleOAuthService.getGoogleIdentity('code', 'verifier'),
        (error) => error.code === 'GOOGLE_PROVIDER_TIMEOUT'
      );

      global.fetch = async () => ({
        ok: true,
        json: async () => {
          throw new Error('invalid JSON');
        }
      });
      await assert.rejects(
        googleOAuthService.getGoogleIdentity('code', 'verifier'),
        (error) => error.code === 'GOOGLE_INVALID_RESPONSE'
      );
    } finally {
      global.fetch = originalFetch;
    }
  });
});

test('Google OAuth maps user-info HTTP failures without exposing provider details', async () => {
  await withEnv({}, async () => {
    const originalFetch = global.fetch;
    global.fetch = async (url) => (
      url === 'https://oauth2.googleapis.com/token'
        ? response({ access_token: 'temporary-token' })
        : response({}, false)
    );

    try {
      await assert.rejects(
        googleOAuthService.getGoogleIdentity('code', 'verifier'),
        (error) => error.code === 'GOOGLE_USERINFO_FAILED'
          && !error.message.includes('temporary-token')
      );
    } finally {
      global.fetch = originalFetch;
    }
  });
});
