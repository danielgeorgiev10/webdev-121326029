const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const authService = require('../src/services/authService');
const userRepo = require('../src/data/userRepo');

async function withRepo(stubs, run) {
  const originals = Object.fromEntries(
    Object.keys(stubs).map((name) => [name, userRepo[name]])
  );
  Object.assign(userRepo, stubs);
  try {
    await run();
  } finally {
    Object.assign(userRepo, originals);
  }
}

test('authService login rejects unknown users with invalid-credentials code', async () => {
  await withRepo({ findUserByEmail: async () => null }, async () => {
    await assert.rejects(
      authService.login('unknown@example.com', 'password'),
      (error) => error.code === 'INVALID_CREDENTIALS'
        && error.message === 'Invalid email or password'
    );
  });
});

test('authService login rejects an incorrect password', async () => {
  const passwordHash = await bcrypt.hash('correct-password', 4);
  await withRepo({
    findUserByEmail: async () => ({ id: 'user-1', password_hash: passwordHash })
  }, async () => {
    await assert.rejects(
      authService.login('student@example.com', 'incorrect-password'),
      (error) => error.code === 'INVALID_CREDENTIALS'
    );
  });
});

test('authService login creates a 24-hour session for a valid password', async () => {
  const passwordHash = await bcrypt.hash('correct-password', 4);
  const session = { id: 'session-1', expires_at: new Date() };
  let created;
  const before = Date.now();

  await withRepo({
    findUserByEmail: async () => ({ id: 'user-1', password_hash: passwordHash }),
    createSession: async (...args) => {
      created = args;
      return session;
    }
  }, async () => {
    assert.strictEqual(
      await authService.login('student@example.com', 'correct-password'),
      session
    );
  });

  assert.strictEqual(created[0], 'user-1');
  assert.ok(created[1].getTime() >= before + 24 * 60 * 60 * 1000 - 100);
  assert.ok(created[1].getTime() <= Date.now() + 24 * 60 * 60 * 1000 + 100);
});

test('authService logout deletes an existing session and ignores an absent one', async () => {
  const deleted = [];
  await withRepo({
    deleteSession: async (sessionId) => deleted.push(sessionId)
  }, async () => {
    await authService.logout();
    await authService.logout(null);
    await authService.logout('session-1');
  });

  assert.deepStrictEqual(deleted, ['session-1']);
});

test('authService authorize handles absent, expired, and valid sessions', async () => {
  const session = { id: 'session-1', user_id: 'user-1' };
  const lookups = [];
  await withRepo({
    findSessionById: async (sessionId) => {
      lookups.push(sessionId);
      return sessionId === 'session-1' ? session : null;
    }
  }, async () => {
    assert.strictEqual(await authService.authorize(), null);
    assert.strictEqual(await authService.authorize('expired-session'), null);
    assert.strictEqual(await authService.authorize('session-1'), session);
  });

  assert.deepStrictEqual(lookups, ['expired-session', 'session-1']);
});
