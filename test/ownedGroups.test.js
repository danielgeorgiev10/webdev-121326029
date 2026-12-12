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

test('[AC-OwnedGroups-1] Unauthenticated request to GET /api/groups/owned returns 401', async () => {
  const res = await fetch(`${baseUrl}/api/groups/owned`);
  assert.strictEqual(res.status, 401);
});

test('[AC-OwnedGroups-2] Authenticated user with owned groups receives only their own groups', async () => {
  // Create User A
  const emailA = `userA-${Date.now()}@example.com`;
  const passHash = await bcrypt.hash('password123', 10);
  const userARes = await db.query('INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id', [emailA, passHash]);
  const userIdA = userARes.rows[0].id;

  // Create User B
  const emailB = `userB-${Date.now()}@example.com`;
  const userBRes = await db.query('INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id', [emailB, passHash]);
  const userIdB = userBRes.rows[0].id;

  // Create Course
  const courseRes = await db.query('INSERT INTO courses (name, code) VALUES ($1, $2) RETURNING id', ['Test Course', `COURSE-${Date.now()}`]);
  const courseId = courseRes.rows[0].id;

  // Create Groups for A and B
  const groupARes = await db.query('INSERT INTO study_groups (name, course_id, owner_id, max_capacity) VALUES ($1, $2, $3, $4) RETURNING id, name', ['Group A', courseId, userIdA, 10]);
  const groupAId = groupARes.rows[0].id;
  await db.query('INSERT INTO study_groups (name, course_id, owner_id, max_capacity) VALUES ($1, $2, $3, $4)', ['Group B', courseId, userIdB, 10]);

  try {
    // Login as User A
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: 'password123' })
    });
    const setCookie = loginRes.headers.get('set-cookie');

    // Fetch owned groups
    const res = await fetch(`${baseUrl}/api/groups/owned`, {
      headers: { Cookie: setCookie }
    });
    assert.strictEqual(res.status, 200);
    const groups = await res.json();

    // Verify User A only sees their own group
    assert.strictEqual(groups.length, 1);
    assert.strictEqual(groups[0].id, groupAId);
    assert.strictEqual(groups[0].name, 'Group A');
    assert.strictEqual(groups[0].course_id, courseId);

  } finally {
    // Cleanup in correct foreign key order: study_groups -> sessions -> users -> courses
    await db.query('DELETE FROM study_groups WHERE owner_id IN ($1, $2)', [userIdA, userIdB]);
    await db.query('DELETE FROM sessions WHERE user_id IN ($1, $2)', [userIdA, userIdB]);
    await db.query('DELETE FROM users WHERE id IN ($1, $2)', [userIdA, userIdB]);
    await db.query('DELETE FROM courses WHERE id = $1', [courseId]);
  }
});

test('[AC-OwnedGroups-3] Authenticated user with no owned groups receives an empty array', async () => {
  const email = `empty-${Date.now()}@example.com`;
  const passHash = await bcrypt.hash('password123', 10);
  const userRes = await db.query('INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id', [email, passHash]);
  const userId = userRes.rows[0].id;

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'password123' })
    });
    const setCookie = loginRes.headers.get('set-cookie');

    const res = await fetch(`${baseUrl}/api/groups/owned`, {
      headers: { Cookie: setCookie }
    });
    assert.strictEqual(res.status, 200);
    const groups = await res.json();
    assert.ok(Array.isArray(groups));
    assert.strictEqual(groups.length, 0);

  } finally {
    // Cleanup in correct foreign key order: sessions -> users
    await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
    await db.query('DELETE FROM users WHERE id = $1', [userId]);
  }
});
