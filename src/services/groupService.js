const groupRepo = require('../data/groupRepo');

/**
 * Retrieves all study groups owned by the specified user.
 * @param {string} userId - The UUID of the user.
 * @returns {Promise<Array>} - Array of groups.
 */
async function getOwnedGroups(userId) {
  if (!userId) {
    throw new Error('User ID is required');
  }
  return await groupRepo.findGroupsByOwner(userId);
}

module.exports = {
  getOwnedGroups
};
