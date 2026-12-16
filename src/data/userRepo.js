const db = require('./db');

async function findUserByEmail(email) {
  const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  return result.rows[0] || null;
}

async function findUserByGoogleSub(googleSub) {
  const result = await db.query(
    `SELECT users.id
     FROM users
     JOIN user_google_accounts ON user_google_accounts.user_id = users.id
     WHERE user_google_accounts.google_sub = $1`,
    [googleSub]
  );
  return result.rows[0] || null;
}

async function findGoogleAccountByUserId(userId) {
  const result = await db.query(
    'SELECT google_sub FROM user_google_accounts WHERE user_id = $1',
    [userId]
  );
  return result.rows[0] || null;
}

async function linkGoogleAccount(userId, googleSub) {
  const inserted = await db.query(
    `INSERT INTO user_google_accounts (user_id, google_sub)
     VALUES ($1, $2)
     ON CONFLICT DO NOTHING
     RETURNING user_id, google_sub`,
    [userId, googleSub]
  );
  if (inserted.rows[0]) {
    return true;
  }

  const existing = await db.query(
    `SELECT user_id, google_sub
     FROM user_google_accounts
     WHERE user_id = $1 OR google_sub = $2`,
    [userId, googleSub]
  );
  return existing.rows.length === 1
    && existing.rows[0].user_id === userId
    && existing.rows[0].google_sub === googleSub;
}

async function createSession(userId, expiresAt) {
  const result = await db.query(
    'INSERT INTO sessions (user_id, expires_at) VALUES ($1, $2) RETURNING id, user_id, expires_at',
    [userId, expiresAt]
  );
  return result.rows[0];
}

async function findSessionById(sessionId) {
  const result = await db.query(
    'SELECT * FROM sessions WHERE id = $1 AND expires_at > NOW()',
    [sessionId]
  );
  return result.rows[0] || null;
}

async function deleteSession(sessionId) {
  await db.query('DELETE FROM sessions WHERE id = $1', [sessionId]);
}

module.exports = {
  findUserByEmail,
  findUserByGoogleSub,
  findGoogleAccountByUserId,
  linkGoogleAccount,
  createSession,
  findSessionById,
  deleteSession
};
