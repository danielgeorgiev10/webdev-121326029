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

  return createSession(user.id);
}

async function loginWithGoogle(googleSub) {
  const user = await userRepo.findUserByGoogleSub(googleSub);
  if (!user) {
    const error = new Error('This Google account is not linked to a StudyGroups account.');
    error.code = 'GOOGLE_ACCOUNT_NOT_LINKED';
    throw error;
  }

  return createSession(user.id);
}

async function linkGoogleAccount(userId, googleSub) {
  if (!userId || !googleSub) {
    throw new TypeError('A user and Google account are required.');
  }

  const linked = await userRepo.linkGoogleAccount(userId, googleSub);
  if (!linked) {
    const error = new Error('This Google account is already linked to another account.');
    error.code = 'GOOGLE_ACCOUNT_ALREADY_LINKED';
    throw error;
  }
}

async function isGoogleAccountLinked(userId) {
  const account = await userRepo.findGoogleAccountByUserId(userId);
  return Boolean(account);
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

function createSession(userId) {
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return userRepo.createSession(userId, expiresAt);
}

module.exports = {
  login,
  loginWithGoogle,
  linkGoogleAccount,
  isGoogleAccountLinked,
  logout,
  authorize
};
