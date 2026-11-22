const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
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

test('[AC-11] A visitor who opens the upcoming meetings page without signing in is redirected to the login page', async () => {
  const res = await fetch(`${baseUrl}/meetings.html`, {
    redirect: 'manual'
  });
  assert.strictEqual(res.status, 302);
  const location = res.headers.get('location');
  assert.strictEqual(location, '/login.html');
});

test('[AC-12] A student who signs in with a valid test account and opens the upcoming meetings page sees all upcoming meetings belonging to their groups, with each meeting\'s group name, date, time and physical location', async () => {
  const testEmail = `test-${Date.now()}@example.com`;
  const passwordHash = await bcrypt.hash('password123', 10);
  
  const userRes = await db.query(
    'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
    [testEmail, passwordHash]
  );
  const userId = userRes.rows[0].id;

  const courseRes = await db.query(
    'INSERT INTO courses (name, code) VALUES ($1, $2) RETURNING id',
    ['Test Course', `TST-${Date.now()}`]
  );
  const courseId = courseRes.rows[0].id;

  const groupRes = await db.query(
    'INSERT INTO study_groups (name, course_id, owner_id, max_capacity) VALUES ($1, $2, $3, $4) RETURNING id',
    ['Test Study Group', courseId, userId, 10]
  );
  const groupId = groupRes.rows[0].id;

  await db.query(
    'INSERT INTO memberships (user_id, group_id, status) VALUES ($1, $2, $3)',
    [userId, groupId, 'active']
  );

  const meetingAt = new Date(Date.now() + 86400000).toISOString();
  const meetingRes = await db.query(
    'INSERT INTO meetings (group_id, meeting_at, location) VALUES ($1, $2, $3) RETURNING id',
    [groupId, meetingAt, 'Test Library Room 101']
  );
  const meetingId = meetingRes.rows[0].id;

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'password123' })
    });
    assert.strictEqual(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie);

    const meetingsRes = await fetch(`${baseUrl}/api/meetings/upcoming`, {
      headers: { Cookie: setCookie }
    });
    assert.strictEqual(meetingsRes.status, 200);
    const meetings = await meetingsRes.json();
    assert.ok(Array.isArray(meetings));
    
    const found = meetings.find(m => m.id === meetingId);
    assert.ok(found);
    assert.strictEqual(found.group_name, 'Test Study Group');
    assert.strictEqual(found.location, 'Test Library Room 101');
    assert.ok(found.meeting_at);

  } finally {
    await db.query('DELETE FROM meetings WHERE id = $1', [meetingId]).catch(() => {});
    await db.query('DELETE FROM memberships WHERE user_id = $1', [userId]).catch(() => {});
    await db.query('DELETE FROM study_groups WHERE id = $1', [groupId]).catch(() => {});
    await db.query('DELETE FROM courses WHERE id = $1', [courseId]).catch(() => {});
    await db.query('DELETE FROM users WHERE id = $1', [userId]).catch(() => {});
    await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]).catch(() => {});
  }
});

test('[AC-13] When an upcoming meeting is deleted from the database and the student reloads the upcoming meetings page, that meeting no longer appears in the list', async () => {
  const testEmail = `test-del-${Date.now()}@example.com`;
  const passwordHash = await bcrypt.hash('password123', 10);
  
  const userRes = await db.query(
    'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
    [testEmail, passwordHash]
  );
  const userId = userRes.rows[0].id;

  const courseRes = await db.query(
    'INSERT INTO courses (name, code) VALUES ($1, $2) RETURNING id',
    ['Test Course Del', `TST-DEL-${Date.now()}`]
  );
  const courseId = courseRes.rows[0].id;

  const groupRes = await db.query(
    'INSERT INTO study_groups (name, course_id, owner_id, max_capacity) VALUES ($1, $2, $3, $4) RETURNING id',
    ['Test Del Group', courseId, userId, 10]
  );
  const groupId = groupRes.rows[0].id;

  await db.query(
    'INSERT INTO memberships (user_id, group_id, status) VALUES ($1, $2, $3)',
    [userId, groupId, 'active']
  );

  const meetingAt = new Date(Date.now() + 86400000).toISOString();
  const meetingRes = await db.query(
    'INSERT INTO meetings (group_id, meeting_at, location) VALUES ($1, $2, $3) RETURNING id',
    [groupId, meetingAt, 'Test Location Del']
  );
  const meetingId = meetingRes.rows[0].id;

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'password123' })
    });
    const setCookie = loginRes.headers.get('set-cookie');

    let meetingsRes = await fetch(`${baseUrl}/api/meetings/upcoming`, {
      headers: { Cookie: setCookie }
    });
    let meetings = await meetingsRes.json();
    assert.ok(meetings.some(m => m.id === meetingId));

    await db.query('DELETE FROM meetings WHERE id = $1', [meetingId]);

    meetingsRes = await fetch(`${baseUrl}/api/meetings/upcoming`, {
      headers: { Cookie: setCookie }
    });
    meetings = await meetingsRes.json();
    assert.strictEqual(meetings.some(m => m.id === meetingId), false);

  } finally {
    await db.query('DELETE FROM meetings WHERE id = $1', [meetingId]).catch(() => {});
    await db.query('DELETE FROM memberships WHERE user_id = $1', [userId]).catch(() => {});
    await db.query('DELETE FROM study_groups WHERE id = $1', [groupId]).catch(() => {});
    await db.query('DELETE FROM courses WHERE id = $1', [courseId]).catch(() => {});
    await db.query('DELETE FROM users WHERE id = $1', [userId]).catch(() => {});
    await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]).catch(() => {});
  }
});
