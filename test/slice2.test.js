const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const app = require('../src/app');
const db = require('../src/data/db');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://localhost:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => {
    server.close(resolve);
  });
});

test('[AC-14] A group owner can create a meeting for a group they own by providing a future date and time and a physical location', async () => {
  let userId = null;
  let courseId = null;
  let groupId = null;
  let testError = null;

  try {
    const testEmail = `owner-${crypto.randomUUID()}@example.com`;
    const passwordHash = await bcrypt.hash('password123', 10);
    
    const userRes = await db.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [testEmail, passwordHash]
    );
    userId = userRes.rows[0].id;

    const courseRes = await db.query(
      'INSERT INTO courses (name, code) VALUES ($1, $2) RETURNING id',
      ['Test Course AC14', `TST-AC14-${crypto.randomUUID()}`]
    );
    courseId = courseRes.rows[0].id;

    const groupRes = await db.query(
      'INSERT INTO study_groups (name, course_id, owner_id, max_capacity) VALUES ($1, $2, $3, $4) RETURNING id',
      ['Test Group AC14', courseId, userId, 10]
    );
    groupId = groupRes.rows[0].id;

    const meetingAt = new Date(Date.now() + 86400000).toISOString();
    const location = `Science Building Room ${crypto.randomUUID()}`;

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'password123' })
    });
    assert.strictEqual(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie);

    const res = await fetch(`${baseUrl}/api/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': setCookie
      },
      body: JSON.stringify({
        group_id: groupId,
        meeting_at: meetingAt,
        location: location
      })
    });

    assert.strictEqual(res.status, 201);
    const meeting = await res.json();
    assert.ok(meeting.id);
    const createdMeetingId = meeting.id;
    assert.strictEqual(meeting.group_id, groupId);
    assert.strictEqual(meeting.location, location);
    assert.ok(meeting.meeting_at);

    // Database verification
    const dbRes = await db.query(
      'SELECT id, group_id, meeting_at, location FROM meetings WHERE id = $1',
      [createdMeetingId]
    );
    assert.strictEqual(dbRes.rows.length, 1);
    assert.strictEqual(dbRes.rows[0].group_id, groupId);
    assert.strictEqual(dbRes.rows[0].location, location);
    assert.strictEqual(new Date(dbRes.rows[0].meeting_at).toISOString(), new Date(meetingAt).toISOString());

  } catch (err) {
    testError = err;
  } finally {
    const cleanupErrors = [];
    if (groupId) {
      try { await db.query('DELETE FROM meetings WHERE group_id = $1', [groupId]); } catch (e) { cleanupErrors.push(e); }
      try { await db.query('DELETE FROM study_groups WHERE id = $1', [groupId]); } catch (e) { cleanupErrors.push(e); }
    }
    if (courseId) {
      try { await db.query('DELETE FROM courses WHERE id = $1', [courseId]); } catch (e) { cleanupErrors.push(e); }
    }
    if (userId) {
      try { await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]); } catch (e) { cleanupErrors.push(e); }
      try { await db.query('DELETE FROM users WHERE id = $1', [userId]); } catch (e) { cleanupErrors.push(e); }
    }

    if (cleanupErrors.length > 0) {
      if (testError) {
        throw new AggregateError([testError, ...cleanupErrors], `Test failed and cleanup encountered ${cleanupErrors.length} errors`);
      }
      throw new AggregateError(cleanupErrors, `Cleanup failed with ${cleanupErrors.length} errors`);
    } else if (testError) {
      throw testError;
    }
  }
});

test('[AC-15] A meeting cannot be created for a group that does not exist; the request is refused with 404', async () => {
  let userId = null;
  let testError = null;

  try {
    const testEmail = `user-${crypto.randomUUID()}@example.com`;
    const passwordHash = await bcrypt.hash('password123', 10);
    
    const userRes = await db.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [testEmail, passwordHash]
    );
    userId = userRes.rows[0].id;

    const nonExistentGroupId = crypto.randomUUID();
    const meetingAt = new Date(Date.now() + 86400000).toISOString();
    const location = `Ghost Room ${crypto.randomUUID()}`;

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'password123' })
    });
    assert.strictEqual(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie);

    const res = await fetch(`${baseUrl}/api/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': setCookie
      },
      body: JSON.stringify({
        group_id: nonExistentGroupId,
        meeting_at: meetingAt,
        location: location
      })
    });

    assert.strictEqual(res.status, 404);

    // Database verification: confirm no meeting was inserted
    const dbRes = await db.query(
      'SELECT count(*) FROM meetings WHERE location = $1',
      [location]
    );
    assert.strictEqual(parseInt(dbRes.rows[0].count, 10), 0);

  } catch (err) {
    testError = err;
  } finally {
    const cleanupErrors = [];
    if (userId) {
      try { await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]); } catch (e) { cleanupErrors.push(e); }
      try { await db.query('DELETE FROM users WHERE id = $1', [userId]); } catch (e) { cleanupErrors.push(e); }
    }

    if (cleanupErrors.length > 0) {
      if (testError) {
        throw new AggregateError([testError, ...cleanupErrors], `Test failed and cleanup encountered ${cleanupErrors.length} errors`);
      }
      throw new AggregateError(cleanupErrors, `Cleanup failed with ${cleanupErrors.length} errors`);
    } else if (testError) {
      throw testError;
    }
  }
});

test('[AC-16] A student who is not the group owner cannot create a meeting for that group; the request is refused with 403', async () => {
  let ownerId = null;
  let studentId = null;
  let courseId = null;
  let groupId = null;
  let testError = null;

  try {
    const ownerEmail = `owner-${crypto.randomUUID()}@example.com`;
    const studentEmail = `student-${crypto.randomUUID()}@example.com`;
    const passwordHash = await bcrypt.hash('password123', 10);

    const ownerRes = await db.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [ownerEmail, passwordHash]
    );
    ownerId = ownerRes.rows[0].id;

    const studentRes = await db.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [studentEmail, passwordHash]
    );
    studentId = studentRes.rows[0].id;

    const courseRes = await db.query(
      'INSERT INTO courses (name, code) VALUES ($1, $2) RETURNING id',
      ['Test Course AC16', `TST-AC16-${crypto.randomUUID()}`]
    );
    courseId = courseRes.rows[0].id;

    const groupRes = await db.query(
      'INSERT INTO study_groups (name, course_id, owner_id, max_capacity) VALUES ($1, $2, $3, $4) RETURNING id',
      ['Test Group AC16', courseId, ownerId, 10]
    );
    groupId = groupRes.rows[0].id;

    const meetingAt = new Date(Date.now() + 86400000).toISOString();
    const location = `Forbidden Room ${crypto.randomUUID()}`;

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: studentEmail, password: 'password123' })
    });
    assert.strictEqual(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie);

    const res = await fetch(`${baseUrl}/api/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': setCookie
      },
      body: JSON.stringify({
        group_id: groupId,
        meeting_at: meetingAt,
        location: location
      })
    });

    assert.strictEqual(res.status, 403);

    // Database verification: confirm no meeting was inserted for this group
    const dbRes = await db.query(
      'SELECT count(*) FROM meetings WHERE group_id = $1',
      [groupId]
    );
    assert.strictEqual(parseInt(dbRes.rows[0].count, 10), 0);

  } catch (err) {
    testError = err;
  } finally {
    const cleanupErrors = [];
    if (groupId) {
      try { await db.query('DELETE FROM meetings WHERE group_id = $1', [groupId]); } catch (e) { cleanupErrors.push(e); }
      try { await db.query('DELETE FROM study_groups WHERE id = $1', [groupId]); } catch (e) { cleanupErrors.push(e); }
    }
    if (courseId) {
      try { await db.query('DELETE FROM courses WHERE id = $1', [courseId]); } catch (e) { cleanupErrors.push(e); }
    }
    if (ownerId || studentId) {
      const ids = [ownerId, studentId].filter(Boolean);
      try { await db.query('DELETE FROM sessions WHERE user_id = ANY($1)', [ids]); } catch (e) { cleanupErrors.push(e); }
      try { await db.query('DELETE FROM users WHERE id = ANY($1)', [ids]); } catch (e) { cleanupErrors.push(e); }
    }

    if (cleanupErrors.length > 0) {
      if (testError) {
        throw new AggregateError([testError, ...cleanupErrors], `Test failed and cleanup encountered ${cleanupErrors.length} errors`);
      }
      throw new AggregateError(cleanupErrors, `Cleanup failed with ${cleanupErrors.length} errors`);
    } else if (testError) {
      throw testError;
    }
  }
});

test('[AC-17] A meeting with a date and time in the past is refused with 400', async () => {
  let userId = null;
  let courseId = null;
  let groupId = null;
  let testError = null;

  try {
    const testEmail = `owner-past-${crypto.randomUUID()}@example.com`;
    const passwordHash = await bcrypt.hash('password123', 10);
    
    const userRes = await db.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [testEmail, passwordHash]
    );
    userId = userRes.rows[0].id;

    const courseRes = await db.query(
      'INSERT INTO courses (name, code) VALUES ($1, $2) RETURNING id',
      ['Test Course AC17', `TST-AC17-${crypto.randomUUID()}`]
    );
    courseId = courseRes.rows[0].id;

    const groupRes = await db.query(
      'INSERT INTO study_groups (name, course_id, owner_id, max_capacity) VALUES ($1, $2, $3, $4) RETURNING id',
      ['Test Group AC17', courseId, userId, 10]
    );
    groupId = groupRes.rows[0].id;

    const meetingAt = new Date(Date.now() - 86400000).toISOString();
    const location = `Past Time Room ${crypto.randomUUID()}`;

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'password123' })
    });
    assert.strictEqual(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie);

    const res = await fetch(`${baseUrl}/api/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': setCookie
      },
      body: JSON.stringify({
        group_id: groupId,
        meeting_at: meetingAt,
        location: location
      })
    });

    assert.strictEqual(res.status, 400);

    // Database verification: confirm no meeting was inserted for this group
    const dbRes = await db.query(
      'SELECT count(*) FROM meetings WHERE group_id = $1',
      [groupId]
    );
    assert.strictEqual(parseInt(dbRes.rows[0].count, 10), 0);

  } catch (err) {
    testError = err;
  } finally {
    const cleanupErrors = [];
    if (groupId) {
      try { await db.query('DELETE FROM meetings WHERE group_id = $1', [groupId]); } catch (e) { cleanupErrors.push(e); }
      try { await db.query('DELETE FROM study_groups WHERE id = $1', [groupId]); } catch (e) { cleanupErrors.push(e); }
    }
    if (courseId) {
      try { await db.query('DELETE FROM courses WHERE id = $1', [courseId]); } catch (e) { cleanupErrors.push(e); }
    }
    if (userId) {
      try { await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]); } catch (e) { cleanupErrors.push(e); }
      try { await db.query('DELETE FROM users WHERE id = $1', [userId]); } catch (e) { cleanupErrors.push(e); }
    }

    if (cleanupErrors.length > 0) {
      if (testError) {
        throw new AggregateError([testError, ...cleanupErrors], `Test failed and cleanup encountered ${cleanupErrors.length} errors`);
      }
      throw new AggregateError(cleanupErrors, `Cleanup failed with ${cleanupErrors.length} errors`);
    } else if (testError) {
      throw testError;
    }
  }
});

test('Unauthenticated request to POST /api/meetings returns 401', async () => {
  const res = await fetch(`${baseUrl}/api/meetings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      group_id: crypto.randomUUID(),
      meeting_at: new Date(Date.now() + 86400000).toISOString(),
      location: 'No Auth Room'
    })
  });

  assert.strictEqual(res.status, 401);
});
