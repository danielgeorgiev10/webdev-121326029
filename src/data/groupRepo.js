const db = require('./db');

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

async function findCourseById(courseId) {
  const result = await db.query(
    'SELECT id, name, code FROM courses WHERE id = $1',
    [courseId]
  );
  return result.rows[0] || null;
}

async function createGroupWithOwner({ name, description, course_id, owner_id, max_capacity }) {
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');
    const groupResult = await client.query(
      `
        INSERT INTO study_groups (name, description, course_id, owner_id, max_capacity)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, name, description, course_id, owner_id, max_capacity
      `,
      [name, description, course_id, owner_id, max_capacity]
    );
    const group = groupResult.rows[0];

    await client.query(
      `
        INSERT INTO memberships (user_id, group_id, status)
        VALUES ($1, $2, 'active')
      `,
      [owner_id, group.id]
    );

    await client.query('COMMIT');
    return group;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function searchOpenGroups({ course = '', name = '' } = {}) {
  const filters = [];
  const values = [];

  if (course.trim()) {
    values.push(`%${course.trim()}%`);
    filters.push(`(c.name ILIKE $${values.length} OR c.code ILIKE $${values.length})`);
  }

  if (name.trim()) {
    values.push(`%${name.trim()}%`);
    filters.push(`g.name ILIKE $${values.length}`);
  }

  const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
  const result = await db.query(
    `
      SELECT
        g.id,
        g.name,
        g.description,
        g.course_id,
        c.name AS course_name,
        c.code AS course_code,
        g.max_capacity,
        COUNT(m.id) FILTER (WHERE m.status = 'active') AS member_count
      FROM study_groups g
      JOIN courses c ON c.id = g.course_id
      LEFT JOIN memberships m ON m.group_id = g.id
      ${whereClause}
      GROUP BY g.id, c.id
      HAVING COUNT(m.id) FILTER (WHERE m.status = 'active') < g.max_capacity
      ORDER BY g.name ASC
    `,
    values
  );

  return result.rows.map((group) => ({
    ...group,
    member_count: Number(group.member_count),
    available_capacity: group.max_capacity - Number(group.member_count)
  }));
}

async function findGroupWithCapacity(groupId) {
  const result = await db.query(
    `
      SELECT
        g.id,
        g.name,
        g.description,
        g.course_id,
        g.owner_id,
        g.max_capacity,
        COUNT(m.id) FILTER (WHERE m.status = 'active') AS member_count
      FROM study_groups g
      LEFT JOIN memberships m ON m.group_id = g.id
      WHERE g.id = $1
      GROUP BY g.id
    `,
    [groupId]
  );

  if (!result.rows[0]) {
    return null;
  }

  return {
    ...result.rows[0],
    member_count: Number(result.rows[0].member_count),
    available_capacity: result.rows[0].max_capacity - Number(result.rows[0].member_count)
  };
}

async function findMembership(userId, groupId) {
  const result = await db.query(
    `
      SELECT id, user_id, group_id, status
      FROM memberships
      WHERE user_id = $1 AND group_id = $2
    `,
    [userId, groupId]
  );
  return result.rows[0] || null;
}

async function joinGroup(userId, groupId) {
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');
    const groupResult = await client.query(
      `
        SELECT id, max_capacity
        FROM study_groups
        WHERE id = $1
        FOR UPDATE
      `,
      [groupId]
    );

    if (!groupResult.rows[0]) {
      await client.query('ROLLBACK');
      return { status: 'not_found' };
    }

    const membershipResult = await client.query(
      `
        SELECT status
        FROM memberships
        WHERE user_id = $1 AND group_id = $2
        FOR UPDATE
      `,
      [userId, groupId]
    );
    const membership = membershipResult.rows[0];

    if (membership?.status === 'active') {
      await client.query('ROLLBACK');
      return { status: 'already_member' };
    }

    if (membership?.status === 'pending') {
      await client.query('ROLLBACK');
      return { status: 'invitation_pending' };
    }

    const countResult = await client.query(
      `
        SELECT COUNT(*)::integer AS member_count
        FROM memberships
        WHERE group_id = $1 AND status = 'active'
      `,
      [groupId]
    );

    if (countResult.rows[0].member_count >= groupResult.rows[0].max_capacity) {
      await client.query('ROLLBACK');
      return { status: 'full' };
    }

    if (membership) {
      await client.query(
        `
          UPDATE memberships
          SET status = 'active'
          WHERE user_id = $1 AND group_id = $2
        `,
        [userId, groupId]
      );
    } else {
      await client.query(
        `
          INSERT INTO memberships (user_id, group_id, status)
          VALUES ($1, $2, 'active')
        `,
        [userId, groupId]
      );
    }

    await client.query('COMMIT');
    return { status: 'joined' };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function findUserByEmail(email) {
  const result = await db.query(
    'SELECT id, email FROM users WHERE email = $1',
    [email]
  );
  return result.rows[0] || null;
}

async function createInvitation(groupId, invitedUserId) {
  const result = await db.query(
    `
      INSERT INTO memberships (user_id, group_id, status)
      VALUES ($1, $2, 'pending')
      ON CONFLICT (user_id, group_id)
      DO UPDATE SET status = 'pending'
      WHERE memberships.status = 'declined'
      RETURNING id, user_id, group_id, status
    `,
    [invitedUserId, groupId]
  );
  return result.rows[0] || null;
}

async function findPendingInvitations(userId) {
  const result = await db.query(
    `
      SELECT
        m.id AS invitation_id,
        g.id AS group_id,
        g.name AS group_name,
        g.description,
        c.name AS course_name,
        c.code AS course_code
      FROM memberships m
      JOIN study_groups g ON g.id = m.group_id
      JOIN courses c ON c.id = g.course_id
      WHERE m.user_id = $1 AND m.status = 'pending'
      ORDER BY g.name ASC
    `,
    [userId]
  );
  return result.rows;
}

async function acceptInvitation(userId, groupId) {
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');
    const membershipResult = await client.query(
      `
        SELECT id, status
        FROM memberships
        WHERE user_id = $1 AND group_id = $2
        FOR UPDATE
      `,
      [userId, groupId]
    );

    if (!membershipResult.rows[0] || membershipResult.rows[0].status !== 'pending') {
      await client.query('ROLLBACK');
      return { status: 'not_found' };
    }

    const groupResult = await client.query(
      `
        SELECT id, max_capacity
        FROM study_groups
        WHERE id = $1
        FOR UPDATE
      `,
      [groupId]
    );
    const countResult = await client.query(
      `
        SELECT COUNT(*)::integer AS member_count
        FROM memberships
        WHERE group_id = $1 AND status = 'active'
      `,
      [groupId]
    );

    if (countResult.rows[0].member_count >= groupResult.rows[0].max_capacity) {
      await client.query('ROLLBACK');
      return { status: 'full' };
    }

    await client.query(
      `
        UPDATE memberships
        SET status = 'active'
        WHERE user_id = $1 AND group_id = $2
      `,
      [userId, groupId]
    );

    await client.query('COMMIT');
    return { status: 'accepted' };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function declineInvitation(userId, groupId) {
  const result = await db.query(
    `
      UPDATE memberships
      SET status = 'declined'
      WHERE user_id = $1 AND group_id = $2 AND status = 'pending'
      RETURNING id
    `,
    [userId, groupId]
  );
  return result.rows[0] || null;
}

async function findMyGroups(userId) {
  const result = await db.query(
    `
      SELECT
        g.id,
        g.name,
        g.description,
        g.course_id,
        c.name AS course_name,
        c.code AS course_code,
        g.owner_id,
        g.max_capacity
      FROM memberships m
      JOIN study_groups g ON g.id = m.group_id
      JOIN courses c ON c.id = g.course_id
      WHERE m.user_id = $1 AND m.status = 'active'
      ORDER BY g.name ASC
    `,
    [userId]
  );
  return result.rows;
}

module.exports = {
  findGroupsByOwner,
  findCourseById,
  createGroupWithOwner,
  searchOpenGroups,
  findGroupWithCapacity,
  findMembership,
  joinGroup,
  findUserByEmail,
  createInvitation,
  findPendingInvitations,
  acceptInvitation,
  declineInvitation,
  findMyGroups
};
