const bcrypt = require('bcrypt');
const userRepo = require('../data/userRepo');

async function login(email, password) {
  const user = await userRepo.findUserByEmail(email);
  if (!user) {
    const error = new Error('Invalid email or password');
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) {
    const error = new Error('Invalid email or password');
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }

  // Session expires in 24 hours
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const session = await userRepo.createSession(user.id, expiresAt);
  return session;
}

async function logout(sessionId) {
  if (sessionId) {
    await userRepo.deleteSession(sessionId);
  }
}

async function authorize(sessionId) {
  if (!sessionId) return null;
  const session = await userRepo.findSessionById(sessionId);
  if (!session) return null;
  return session;
}

module.exports = {
  login,
  logout,
  authorize
};
