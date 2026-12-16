const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/data/db');
const userRepo = require('../src/data/userRepo');

async function withQueries(responses, run) {
  const originalQuery = db.query;
  const queries = [];
  db.query = async (text, params) => {
    queries.push({ text, params });
    const response = responses.shift();
    if (!response) throw new Error('Unexpected database query.');
    return response;
  };
  try {
    await run(queries);
  } finally {
    db.query = originalQuery;
  }
}

test('userRepo looks up Google accounts by stable provider subject and local user', async () => {
  const user = { id: 'user-1' };
  const googleAccount = { google_sub: 'google-sub-1' };
  await withQueries([
    { rows: [user] },
    { rows: [] },
    { rows: [googleAccount] },
    { rows: [] }
  ], async (queries) => {
    assert.strictEqual(await userRepo.findUserByGoogleSub('google-sub-1'), user);
    assert.strictEqual(await userRepo.findUserByGoogleSub('unknown-sub'), null);
    assert.strictEqual(await userRepo.findGoogleAccountByUserId('user-1'), googleAccount);
    assert.strictEqual(await userRepo.findGoogleAccountByUserId('unknown-user'), null);
    assert.match(queries[0].text, /user_google_accounts\.google_sub = \$1/);
    assert.deepStrictEqual(queries[0].params, ['google-sub-1']);
    assert.deepStrictEqual(queries[2].params, ['user-1']);
  });
});

test('userRepo inserts an explicit Google account link and handles idempotent and conflicting links', async () => {
  const linkedRecord = { user_id: 'user-1', google_sub: 'google-sub-1' };
  await withQueries([
    { rows: [linkedRecord] },
    { rows: [] },
    { rows: [linkedRecord] },
    { rows: [] },
    { rows: [{ user_id: 'user-1', google_sub: 'google-sub-1' }] },
    { rows: [] },
    {
      rows: [
        { user_id: 'user-1', google_sub: 'other-sub' },
        { user_id: 'another-user', google_sub: 'google-sub-1' }
      ]
    }
  ], async (queries) => {
    assert.strictEqual(await userRepo.linkGoogleAccount('user-1', 'google-sub-1'), true);
    assert.strictEqual(await userRepo.linkGoogleAccount('user-1', 'google-sub-1'), true);
    assert.strictEqual(await userRepo.linkGoogleAccount('another-user', 'google-sub-1'), false);
    assert.strictEqual(await userRepo.linkGoogleAccount('user-1', 'google-sub-1'), false);
    assert.deepStrictEqual(queries[0].params, ['user-1', 'google-sub-1']);
    assert.match(queries[0].text, /ON CONFLICT DO NOTHING/);
    assert.match(queries[2].text, /WHERE user_id = \$1 OR google_sub = \$2/);
  });
});
