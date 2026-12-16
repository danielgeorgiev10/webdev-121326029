const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/app');
const authService = require('../src/services/authService');
const googleOAuthService = require('../src/services/googleOAuthService');

const config = {
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback',
  SESSION_SECRET: 'test-session-secret',
  NODE_ENV: 'test'
};

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, () => {
      baseUrl = `http://localhost:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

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

async function withOverrides(overrides, run) {
  const originals = new Map(
    Object.keys(overrides).map((key) => [key, authService[key] || googleOAuthService[key]])
  );
  for (const [key, value] of Object.entries(overrides)) {
    if (key in authService) authService[key] = value;
    else googleOAuthService[key] = value;
  }
  try {
    await run();
  } finally {
    for (const [key, value] of originals) {
      if (key in authService) authService[key] = value;
      else googleOAuthService[key] = value;
    }
  }
}

function readCookies(response) {
  const setCookie = response.headers.get('set-cookie') || '';
  return {
    state: setCookie.match(/googleOAuthState=([^;,]*)/)?.[1],
    verifier: setCookie.match(/googleOAuthVerifier=([^;,]*)/)?.[1]
  };
}

async function startGoogleLink(userId = 'user-1') {
  const response = await fetch(`${baseUrl}/api/auth/google/link`, {
    headers: { Cookie: 'sessionId=session-1' },
    redirect: 'manual'
  });
  const cookies = readCookies(response);
  const authorizationUrl = new URL(response.headers.get('location'));
  return {
    response,
    cookies,
    authorizationUrl,
    state: authorizationUrl.searchParams.get('state'),
    userId
  };
}

function callbackCookie(cookies, sessionId = 'session-1') {
  return [
    `googleOAuthState=${cookies.state}`,
    `googleOAuthVerifier=${cookies.verifier}`,
    `sessionId=${sessionId}`
  ].join('; ');
}

test('Google OAuth start sets short-lived protected cookies and redirects to Google', async () => {
  await withEnv({}, async () => {
    const response = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    const location = new URL(response.headers.get('location'));
    const setCookie = response.headers.get('set-cookie');

    assert.strictEqual(response.status, 302);
    assert.strictEqual(location.origin, 'https://accounts.google.com');
    assert.strictEqual(location.searchParams.get('response_type'), 'code');
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.match(setCookie, /Path=\/api\/auth\/google/i);
  });
});

test('Google OAuth start reports missing configuration without exposing secrets', async () => {
  await withEnv({ GOOGLE_CLIENT_SECRET: null }, async () => {
    const response = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    assert.strictEqual(response.status, 302);
    assert.strictEqual(response.headers.get('location'), '/login.html?google=unavailable');
  });
});

test('Google linking requires a signed-in user and exposes linked account status', async () => {
  await withEnv({}, async () => {
    await withOverrides({
      authorize: async (sessionId) => (
        sessionId === 'session-1' ? { user_id: 'user-1' } : null
      ),
      isGoogleAccountLinked: async (userId) => userId === 'user-1'
    }, async () => {
      const signedOut = await fetch(`${baseUrl}/api/auth/google/link`, {
        redirect: 'manual'
      });
      assert.strictEqual(signedOut.status, 401);

      const start = await startGoogleLink();
      assert.strictEqual(start.response.status, 302);
      assert.strictEqual(start.authorizationUrl.searchParams.get('client_id'), config.GOOGLE_CLIENT_ID);
      assert.ok(start.cookies.state);
      assert.ok(start.cookies.verifier);

      const status = await fetch(`${baseUrl}/api/auth/google/status`, {
        headers: { Cookie: 'sessionId=session-1' }
      });
      assert.deepStrictEqual(await status.json(), { linked: true });
    });
  });
});

test('[AC-18] Google linking requires the signed-in user and an explicit link request', async () => {
  await withEnv({}, async () => {
    let linkedWith;
    let identityRequest;
    await withOverrides({
      authorize: async () => ({ user_id: 'user-1' }),
      linkGoogleAccount: async (...args) => {
        linkedWith = args;
      },
      getGoogleIdentity: async (...args) => {
        identityRequest = args;
        return { sub: 'google-sub-1' };
      }
    }, async () => {
      const start = await startGoogleLink();
      const callback = await fetch(
        `${baseUrl}/api/auth/google/callback?state=${encodeURIComponent(start.state)}&code=oauth-code`,
        {
          headers: { Cookie: callbackCookie(start.cookies) },
          redirect: 'manual'
        }
      );

      assert.strictEqual(callback.status, 302);
      assert.strictEqual(callback.headers.get('location'), '/account.html?google=linked');
      assert.deepStrictEqual(linkedWith, ['user-1', 'google-sub-1']);
      assert.deepStrictEqual(identityRequest, ['oauth-code', start.cookies.verifier]);
    });
  });
});

test('Google linking callback refuses a different or expired local session', async () => {
  await withEnv({}, async () => {
    let providerCalled = false;
    let authorizeCalls = 0;
    await withOverrides({
      authorize: async () => {
        authorizeCalls += 1;
        return { user_id: authorizeCalls === 1 ? 'user-1' : 'other-user' };
      },
      getGoogleIdentity: async () => {
        providerCalled = true;
        return { sub: 'google-sub-1' };
      }
    }, async () => {
      const start = await startGoogleLink();
      const callback = await fetch(
        `${baseUrl}/api/auth/google/callback?state=${encodeURIComponent(start.state)}&code=oauth-code`,
        {
          headers: { Cookie: callbackCookie(start.cookies) },
          redirect: 'manual'
        }
      );

      assert.strictEqual(callback.headers.get('location'), '/login.html?google=reauthenticate');
      assert.strictEqual(providerCalled, false);
    });
  });
});

test('[AC-19] Google sign-in accepts linked identities but does not match accounts by email', async () => {
  await withEnv({}, async () => {
    const session = {
      id: 'google-session-1',
      user_id: 'user-1',
      expires_at: new Date(Date.now() + 60_000).toISOString()
    };
    let loginSub;
    await withOverrides({
      getGoogleIdentity: async () => ({ sub: 'known-google-sub' }),
      loginWithGoogle: async (googleSub) => {
        loginSub = googleSub;
        return session;
      }
    }, async () => {
      const start = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
      const state = new URL(start.headers.get('location')).searchParams.get('state');
      const cookies = readCookies(start);
      const callback = await fetch(
        `${baseUrl}/api/auth/google/callback?state=${encodeURIComponent(state)}&code=oauth-code`,
        {
          headers: {
            Cookie: `googleOAuthState=${cookies.state}; googleOAuthVerifier=${cookies.verifier}`
          },
          redirect: 'manual'
        }
      );

      assert.strictEqual(loginSub, 'known-google-sub');
      assert.strictEqual(callback.headers.get('location'), '/meetings.html');
      assert.match(callback.headers.get('set-cookie'), /sessionId=google-session-1/);
      assert.match(callback.headers.get('set-cookie'), /HttpOnly/i);
      assert.match(callback.headers.get('set-cookie'), /SameSite=Lax/i);
    });
  });
});

test('Google sign-in routes unlinked identities back to password sign-in', async () => {
  await withEnv({}, async () => {
    await withOverrides({
      getGoogleIdentity: async () => ({ sub: 'unlinked-google-sub' }),
      loginWithGoogle: async () => {
        const error = new Error('unlinked');
        error.code = 'GOOGLE_ACCOUNT_NOT_LINKED';
        throw error;
      }
    }, async () => {
      const start = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
      const state = new URL(start.headers.get('location')).searchParams.get('state');
      const cookies = readCookies(start);
      const callback = await fetch(
        `${baseUrl}/api/auth/google/callback?state=${encodeURIComponent(state)}&code=oauth-code`,
        {
          headers: {
            Cookie: `googleOAuthState=${cookies.state}; googleOAuthVerifier=${cookies.verifier}`
          },
          redirect: 'manual'
        }
      );
      assert.strictEqual(callback.headers.get('location'), '/login.html?google=not-linked');
    });
  });
});

test('Google OAuth callback handles invalid state and user cancellation', async () => {
  await withEnv({}, async () => {
    const invalid = await fetch(
      `${baseUrl}/api/auth/google/callback?state=bad`,
      { redirect: 'manual' }
    );
    assert.strictEqual(invalid.headers.get('location'), '/login.html?google=invalid');

    await withOverrides({
      authorize: async () => ({ user_id: 'user-1' })
    }, async () => {
      const start = await startGoogleLink();
      const cancelled = await fetch(
        `${baseUrl}/api/auth/google/callback?state=${encodeURIComponent(start.state)}&error=access_denied`,
        {
          headers: { Cookie: callbackCookie(start.cookies) },
          redirect: 'manual'
        }
      );
      assert.strictEqual(
        cancelled.headers.get('location'),
        '/account.html?google=cancelled'
      );
    });
  });
});

test('Password login uses a SameSite=Lax session cookie for Google callback compatibility', async () => {
  await withEnv({ NODE_ENV: 'production' }, async () => {
    await withOverrides({
      login: async () => ({
        id: 'local-session',
        expires_at: new Date(Date.now() + 60_000)
      })
    }, async () => {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@example.com', password: 'password' })
      });
      assert.strictEqual(response.status, 200);
      assert.match(response.headers.get('set-cookie'), /HttpOnly/i);
      assert.match(response.headers.get('set-cookie'), /Secure/i);
      assert.match(response.headers.get('set-cookie'), /SameSite=Lax/i);
    });
  });
});
