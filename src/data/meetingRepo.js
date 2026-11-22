const db = require('./db');

async function findUpcomingMeetingsByUser(userId) {
  const query = `
    SELECT 
      m.id,
      m.group_id,
      g.name AS group_name,
      m.meeting_at,
      m.location
    FROM meetings m
    JOIN study_groups g ON m.group_id = g.id
    JOIN memberships mem ON mem.group_id = g.id
    WHERE mem.user_id = $1 
      AND mem.status = 'active'
      AND m.meeting_at > NOW()
    ORDER BY m.meeting_at ASC
  `;
  const result = await db.query(query, [userId]);
  return result.rows;
}

module.exports = {
  findUpcomingMeetingsByUser
};
