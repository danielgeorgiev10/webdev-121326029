const db = require('../data/db');
const HEALTH_CHECK_TIMEOUT_MS = 5000;

async function checkDatabaseHealth() {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('Database health check timed out'));
    }, HEALTH_CHECK_TIMEOUT_MS);
  });

  let result;
  try {
    await Promise.race([db.query('SELECT 1'), timeout]);
    result = { status: 'ok', db: 'ok' };
  } catch (error) {
    result = { status: 'error', db: 'down' };
  }

  clearTimeout(timeoutId);
  return result;
}

module.exports = { checkDatabaseHealth };
