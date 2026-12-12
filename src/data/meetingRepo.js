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

async function findGroupById(groupId) {
  const query = `
    SELECT id, name, course_id, owner_id, max_capacity
    FROM study_groups
    WHERE id = $1
  `;
  const result = await db.query(query, [groupId]);
  return result.rows[0] || null;
}

async function insertMeeting({ group_id, meeting_at, location }) {
  const query = `
    INSERT INTO meetings (group_id, meeting_at, location)
    VALUES ($1, $2, $3)
    RETURNING id, group_id, meeting_at, location
  `;
  const result = await db.query(query, [group_id, meeting_at, location]);
  return result.rows[0];
}

module.exports = {
  findUpcomingMeetingsByUser,
  findGroupById,
  insertMeeting
};
