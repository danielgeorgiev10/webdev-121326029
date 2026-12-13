const db = require('../data/db');

async function checkDatabaseHealth(timeoutMs = 5000) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('Database health check timed out'));
    }, timeoutMs);
  });

  try {
    await Promise.race([db.query('SELECT 1'), timeout]);
    return { status: 'ok', db: 'ok' };
  } catch (error) {
    return { status: 'error', db: 'down' };
  } finally {
    clearTimeout(timeoutId);
  }
}

module.exports = { checkDatabaseHealth };
