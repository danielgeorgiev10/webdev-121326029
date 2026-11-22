const db = require('./db');

async function findUserByEmail(email) {
  const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  return result.rows[0] || null;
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
  createSession,
  findSessionById,
  deleteSession
};
