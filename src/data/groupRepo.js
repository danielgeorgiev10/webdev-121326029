const db = require('./db');

/**
 * Finds all study groups owned by a specific user.
 * @param {string} ownerId - The UUID of the user.
 * @returns {Promise<Array>} - Array of group objects { id, name, course_id }.
 */
async function findGroupsByOwner(ownerId) {
  const query = `
    SELECT id, name, course_id 
    FROM study_groups 
    WHERE owner_id = $1
    ORDER BY name ASC;
  `;
  const result = await db.query(query, [ownerId]);
  return result.rows;
}

module.exports = {
  findGroupsByOwner
};
