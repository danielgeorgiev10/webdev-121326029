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
      baseUrl = `http://localhost:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function createUser(label) {
  const email = `${label}-${crypto.randomUUID()}@example.com`;
  const passwordHash = await bcrypt.hash('password123', 10);
  const result = await db.query(
    'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
    [email, passwordHash]
  );
  return { id: result.rows[0].id, email, password: 'password123' };
}

async function createCourse(label) {
  const result = await db.query(
    'INSERT INTO courses (name, code) VALUES ($1, $2) RETURNING id',
    [label, `T-${crypto.randomUUID()}`]
  );
  return result.rows[0].id;
}

async function createGroup(ownerId, courseId, overrides = {}) {
  const result = await db.query(
    `
      INSERT INTO study_groups (name, description, course_id, owner_id, max_capacity)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id
    `,
    [
      overrides.name || `Group ${crypto.randomUUID()}`,
      overrides.description || 'A test study group',
      courseId,
      ownerId,
      overrides.max_capacity || 10
    ]
  );
  const groupId = result.rows[0].id;
  await db.query(
    "INSERT INTO memberships (user_id, group_id, status) VALUES ($1, $2, 'active')",
    [ownerId, groupId]
  );
  return groupId;
}

async function login(user) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user.email, password: user.password })
  });
  assert.strictEqual(response.status, 200);
  return response.headers.get('set-cookie');
}

async function cleanup({ userIds = [], courseIds = [], groupIds = [] }) {
  if (groupIds.length > 0) {
    await db.query('DELETE FROM meetings WHERE group_id = ANY($1)', [groupIds]);
    await db.query('DELETE FROM memberships WHERE group_id = ANY($1)', [groupIds]);
    await db.query('DELETE FROM study_groups WHERE id = ANY($1)', [groupIds]);
  }
  if (userIds.length > 0) {
    await db.query('DELETE FROM sessions WHERE user_id = ANY($1)', [userIds]);
    await db.query('DELETE FROM users WHERE id = ANY($1)', [userIds]);
  }
  if (courseIds.length > 0) {
    await db.query('DELETE FROM courses WHERE id = ANY($1)', [courseIds]);
  }
}

test('[AC-1] A signed-in student creates a group and sees it in the database', async () => {
  const owner = await createUser('owner-ac1');
  const courseId = await createCourse('Course AC1');
  let groupId = null;

  try {
    const cookie = await login(owner);
    const response = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Algorithms Study Circle',
        description: 'Weekly algorithms practice',
        course_id: courseId,
        max_capacity: 6
      })
    });

    assert.strictEqual(response.status, 201);
    const created = await response.json();
    groupId = created.id;
    assert.strictEqual(created.name, 'Algorithms Study Circle');
    assert.strictEqual(created.owner_id, owner.id);

    const stored = await db.query(
      'SELECT name, description, course_id, owner_id, max_capacity FROM study_groups WHERE id = $1',
      [groupId]
    );
    assert.strictEqual(stored.rows.length, 1);
    assert.strictEqual(stored.rows[0].name, 'Algorithms Study Circle');
    assert.strictEqual(stored.rows[0].description, 'Weekly algorithms practice');
    assert.strictEqual(stored.rows[0].course_id, courseId);
    assert.strictEqual(stored.rows[0].owner_id, owner.id);
    assert.strictEqual(stored.rows[0].max_capacity, 6);

    const membership = await db.query(
      "SELECT status FROM memberships WHERE user_id = $1 AND group_id = $2",
      [owner.id, groupId]
    );
    assert.strictEqual(membership.rows[0].status, 'active');
  } finally {
    await cleanup({ userIds: [owner.id], courseIds: [courseId], groupIds: groupId ? [groupId] : [] });
  }
});

test('[AC-2] A student searches open groups by course or name and receives only matching open groups', async () => {
  const owner = await createUser('owner-ac2');
  const courseId = await createCourse('Distributed Systems');
  const otherCourseId = await createCourse('Databases');
  const matchingGroupId = await createGroup(owner.id, courseId, {
    name: 'Distributed Systems Lab',
    max_capacity: 3
  });
  const fullGroupId = await createGroup(owner.id, courseId, {
    name: 'Distributed Systems Full',
    max_capacity: 1
  });
  const otherGroupId = await createGroup(owner.id, otherCourseId, {
    name: 'Database Practice'
  });

  try {
    const cookie = await login(owner);
    const response = await fetch(
      `${baseUrl}/api/groups/open?course=Distributed&name=Lab`,
      { headers: { Cookie: cookie } }
    );

    assert.strictEqual(response.status, 200);
    const groups = await response.json();
    assert.strictEqual(groups.length, 1);
    assert.strictEqual(groups[0].id, matchingGroupId);
    assert.strictEqual(groups[0].available_capacity, 2);
    assert.strictEqual(groups.some((group) => group.id === fullGroupId), false);
    assert.strictEqual(groups.some((group) => group.id === otherGroupId), false);
  } finally {
    await cleanup({
      userIds: [owner.id],
      courseIds: [courseId, otherCourseId],
      groupIds: [matchingGroupId, fullGroupId, otherGroupId]
    });
  }
});

test('[AC-3] A student joins an open group and becomes an active member', async () => {
  const owner = await createUser('owner-ac3');
  const student = await createUser('student-ac3');
  const courseId = await createCourse('Course AC3');
  const groupId = await createGroup(owner.id, courseId, { max_capacity: 2 });

  try {
    const cookie = await login(student);
    const response = await fetch(`${baseUrl}/api/groups/${groupId}/join`, {
      method: 'POST',
      headers: { Cookie: cookie }
    });

    assert.strictEqual(response.status, 200);
    const membership = await db.query(
      "SELECT status FROM memberships WHERE user_id = $1 AND group_id = $2",
      [student.id, groupId]
    );
    assert.strictEqual(membership.rows[0].status, 'active');
  } finally {
    await cleanup({
      userIds: [owner.id, student.id],
      courseIds: [courseId],
      groupIds: [groupId]
    });
  }
});

test('[AC-4] A student cannot join a full group and receives a clear error', async () => {
  const owner = await createUser('owner-ac4');
  const student = await createUser('student-ac4');
  const courseId = await createCourse('Course AC4');
  const groupId = await createGroup(owner.id, courseId, { max_capacity: 1 });

  try {
    const cookie = await login(student);
    const response = await fetch(`${baseUrl}/api/groups/${groupId}/join`, {
      method: 'POST',
      headers: { Cookie: cookie }
    });

    assert.strictEqual(response.status, 409);
    assert.match((await response.json()).error, /full/i);
    const membership = await db.query(
      'SELECT id FROM memberships WHERE user_id = $1 AND group_id = $2',
      [student.id, groupId]
    );
    assert.strictEqual(membership.rows.length, 0);
  } finally {
    await cleanup({
      userIds: [owner.id, student.id],
      courseIds: [courseId],
      groupIds: [groupId]
    });
  }
});

test('[AC-5] A group owner sends an invitation that is stored as pending', async () => {
  const owner = await createUser('owner-ac5');
  const student = await createUser('student-ac5');
  const courseId = await createCourse('Course AC5');
  const groupId = await createGroup(owner.id, courseId);

  try {
    const cookie = await login(owner);
    const response = await fetch(`${baseUrl}/api/groups/${groupId}/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ email: student.email })
    });

    assert.strictEqual(response.status, 201);
    const invitation = await db.query(
      "SELECT status FROM memberships WHERE user_id = $1 AND group_id = $2",
      [student.id, groupId]
    );
    assert.strictEqual(invitation.rows[0].status, 'pending');
  } finally {
    await cleanup({
      userIds: [owner.id, student.id],
      courseIds: [courseId],
      groupIds: [groupId]
    });
  }
});

test('[AC-6] An invited student sees and accepts a pending invitation', async () => {
  const owner = await createUser('owner-ac6');
  const student = await createUser('student-ac6');
  const courseId = await createCourse('Course AC6');
  const groupId = await createGroup(owner.id, courseId, { max_capacity: 2 });
  await db.query(
    "INSERT INTO memberships (user_id, group_id, status) VALUES ($1, $2, 'pending')",
    [student.id, groupId]
  );

  try {
    const cookie = await login(student);
    const listResponse = await fetch(`${baseUrl}/api/groups/invitations`, {
      headers: { Cookie: cookie }
    });
    assert.strictEqual(listResponse.status, 200);
    const invitations = await listResponse.json();
    assert.strictEqual(invitations.length, 1);
    assert.strictEqual(invitations[0].group_id, groupId);

    const acceptResponse = await fetch(
      `${baseUrl}/api/groups/${groupId}/invitations/accept`,
      { method: 'POST', headers: { Cookie: cookie } }
    );
    assert.strictEqual(acceptResponse.status, 200);
    const membership = await db.query(
      "SELECT status FROM memberships WHERE user_id = $1 AND group_id = $2",
      [student.id, groupId]
    );
    assert.strictEqual(membership.rows[0].status, 'active');
  } finally {
    await cleanup({
      userIds: [owner.id, student.id],
      courseIds: [courseId],
      groupIds: [groupId]
    });
  }
});

test('[AC-7] An invited student declines an invitation and it leaves the pending list', async () => {
  const owner = await createUser('owner-ac7');
  const student = await createUser('student-ac7');
  const courseId = await createCourse('Course AC7');
  const groupId = await createGroup(owner.id, courseId);
  await db.query(
    "INSERT INTO memberships (user_id, group_id, status) VALUES ($1, $2, 'pending')",
    [student.id, groupId]
  );

  try {
    const cookie = await login(student);
    const declineResponse = await fetch(
      `${baseUrl}/api/groups/${groupId}/invitations/decline`,
      { method: 'POST', headers: { Cookie: cookie } }
    );
    assert.strictEqual(declineResponse.status, 200);

    const listResponse = await fetch(`${baseUrl}/api/groups/invitations`, {
      headers: { Cookie: cookie }
    });
    assert.strictEqual(listResponse.status, 200);
    assert.deepStrictEqual(await listResponse.json(), []);
  } finally {
    await cleanup({
      userIds: [owner.id, student.id],
      courseIds: [courseId],
      groupIds: [groupId]
    });
  }
});

test('[AC-8] A student cannot accept an invitation when the group is full', async () => {
  const owner = await createUser('owner-ac8');
  const student = await createUser('student-ac8');
  const courseId = await createCourse('Course AC8');
  const groupId = await createGroup(owner.id, courseId, { max_capacity: 1 });
  await db.query(
    "INSERT INTO memberships (user_id, group_id, status) VALUES ($1, $2, 'pending')",
    [student.id, groupId]
  );

  try {
    const cookie = await login(student);
    const response = await fetch(
      `${baseUrl}/api/groups/${groupId}/invitations/accept`,
      { method: 'POST', headers: { Cookie: cookie } }
    );

    assert.strictEqual(response.status, 409);
    assert.match((await response.json()).error, /full/i);
    const membership = await db.query(
      "SELECT status FROM memberships WHERE user_id = $1 AND group_id = $2",
      [student.id, groupId]
    );
    assert.strictEqual(membership.rows[0].status, 'pending');
  } finally {
    await cleanup({
      userIds: [owner.id, student.id],
      courseIds: [courseId],
      groupIds: [groupId]
    });
  }
});

test('Group details endpoint returns capacity and owner status', async () => {
  const owner = await createUser('owner-details');
  const student = await createUser('student-details');
  const courseId = await createCourse('Course Details');
  const groupId = await createGroup(owner.id, courseId, { max_capacity: 3 });

  try {
    const ownerCookie = await login(owner);
    const ownerResponse = await fetch(`${baseUrl}/api/groups/${groupId}`, {
      headers: { Cookie: ownerCookie }
    });
    assert.strictEqual(ownerResponse.status, 200);
    const ownerGroup = await ownerResponse.json();
    assert.strictEqual(ownerGroup.id, groupId);
    assert.strictEqual(ownerGroup.is_owner, true);
    assert.strictEqual(ownerGroup.member_count, 1);
    assert.strictEqual(ownerGroup.available_capacity, 2);

    const studentCookie = await login(student);
    const studentResponse = await fetch(`${baseUrl}/api/groups/${groupId}`, {
      headers: { Cookie: studentCookie }
    });
    assert.strictEqual(studentResponse.status, 200);
    const studentGroup = await studentResponse.json();
    assert.strictEqual(studentGroup.is_owner, false);
  } finally {
    await cleanup({
      userIds: [owner.id, student.id],
      courseIds: [courseId],
      groupIds: [groupId]
    });
  }
});

test('My Groups endpoint returns only active memberships for the signed-in student', async () => {
  const owner = await createUser('owner-my-groups');
  const student = await createUser('student-my-groups');
  const courseId = await createCourse('Course My Groups');
  const joinedGroupId = await createGroup(owner.id, courseId);
  const otherGroupId = await createGroup(owner.id, courseId);

  await db.query(
    "INSERT INTO memberships (user_id, group_id, status) VALUES ($1, $2, 'active')",
    [student.id, joinedGroupId]
  );
  await db.query(
    "INSERT INTO memberships (user_id, group_id, status) VALUES ($1, $2, 'pending')",
    [student.id, otherGroupId]
  );

  try {
    const cookie = await login(student);
    const response = await fetch(`${baseUrl}/api/groups/my`, {
      headers: { Cookie: cookie }
    });
    assert.strictEqual(response.status, 200);
    const groups = await response.json();
    assert.strictEqual(groups.length, 1);
    assert.strictEqual(groups[0].id, joinedGroupId);
    assert.strictEqual(groups[0].is_owner, false);
  } finally {
    await cleanup({
      userIds: [owner.id, student.id],
      courseIds: [courseId],
      groupIds: [joinedGroupId, otherGroupId]
    });
  }
});

test('[AC-9] A group owner creates a meeting from group details and sees it in the group meeting list', async () => {
  const owner = await createUser('owner-ac9');
  const courseId = await createCourse('Course AC9');
  const groupId = await createGroup(owner.id, courseId, { name: 'Owner AC9 Group' });
  const location = `Library Room ${crypto.randomUUID()}`;
  const meetingAt = new Date(Date.now() + 86400000).toISOString();
  let meetingId = null;

  try {
    const cookie = await login(owner);
    const pageResponse = await fetch(
      `${baseUrl}/group-details.html?id=${encodeURIComponent(groupId)}`,
      { headers: { Cookie: cookie } }
    );
    assert.strictEqual(pageResponse.status, 200);
    const page = await pageResponse.text();
    assert.match(page, /id="createMeetingForm"/);
    assert.match(page, /id="groupMeetingsContainer"/);

    const createResponse = await fetch(`${baseUrl}/api/meetings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        group_id: groupId,
        meeting_at: meetingAt,
        location
      })
    });
    assert.strictEqual(createResponse.status, 201);
    const created = await createResponse.json();
    meetingId = created.id;
    assert.strictEqual(created.group_id, groupId);
    assert.strictEqual(created.location, location);

    const meetingsResponse = await fetch(`${baseUrl}/api/meetings/upcoming`, {
      headers: { Cookie: cookie }
    });
    assert.strictEqual(meetingsResponse.status, 200);
    const meetings = await meetingsResponse.json();
    const visibleMeeting = meetings.find((meeting) => meeting.id === meetingId);
    assert.ok(visibleMeeting);
    assert.strictEqual(visibleMeeting.group_id, groupId);
    assert.strictEqual(visibleMeeting.group_name, 'Owner AC9 Group');
    assert.strictEqual(visibleMeeting.location, location);
    assert.strictEqual(new Date(visibleMeeting.meeting_at).toISOString(), meetingAt);
  } finally {
    await cleanup({
      userIds: [owner.id],
      courseIds: [courseId],
      groupIds: [groupId]
    });
  }
});

test('[AC-10] A group member sees upcoming meetings from all their groups and no others', async () => {
  const owner = await createUser('owner-ac10');
  const member = await createUser('member-ac10');
  const courseId = await createCourse('Course AC10');
  const firstGroupId = await createGroup(owner.id, courseId, { name: 'Calculus Group' });
  const secondGroupId = await createGroup(owner.id, courseId, { name: 'Physics Group' });
  const otherGroupId = await createGroup(owner.id, courseId, { name: 'Chemistry Group' });
  const firstLocation = `Room A ${crypto.randomUUID()}`;
  const secondLocation = `Room B ${crypto.randomUUID()}`;
  const otherLocation = `Room C ${crypto.randomUUID()}`;
  const meetingAt = new Date(Date.now() + 86400000).toISOString();

  await db.query(
    "INSERT INTO memberships (user_id, group_id, status) VALUES ($1, $2, 'active'), ($1, $3, 'active')",
    [member.id, firstGroupId, secondGroupId]
  );
  const insertedMeetings = await Promise.all([
    db.query(
      'INSERT INTO meetings (group_id, meeting_at, location) VALUES ($1, $2, $3) RETURNING id',
      [firstGroupId, meetingAt, firstLocation]
    ),
    db.query(
      'INSERT INTO meetings (group_id, meeting_at, location) VALUES ($1, $2, $3) RETURNING id',
      [secondGroupId, meetingAt, secondLocation]
    ),
    db.query(
      'INSERT INTO meetings (group_id, meeting_at, location) VALUES ($1, $2, $3) RETURNING id',
      [otherGroupId, meetingAt, otherLocation]
    )
  ]);
  const firstMeetingId = insertedMeetings[0].rows[0].id;
  const secondMeetingId = insertedMeetings[1].rows[0].id;
  const otherMeetingId = insertedMeetings[2].rows[0].id;

  try {
    const cookie = await login(member);
    const response = await fetch(`${baseUrl}/api/meetings/upcoming`, {
      headers: { Cookie: cookie }
    });
    assert.strictEqual(response.status, 200);
    const meetings = await response.json();
    const firstMeeting = meetings.find((meeting) => meeting.id === firstMeetingId);
    const secondMeeting = meetings.find((meeting) => meeting.id === secondMeetingId);

    assert.ok(firstMeeting);
    assert.ok(secondMeeting);
    assert.strictEqual(firstMeeting.group_name, 'Calculus Group');
    assert.strictEqual(firstMeeting.location, firstLocation);
    assert.strictEqual(new Date(firstMeeting.meeting_at).toISOString(), meetingAt);
    assert.strictEqual(secondMeeting.group_name, 'Physics Group');
    assert.strictEqual(secondMeeting.location, secondLocation);
    assert.strictEqual(new Date(secondMeeting.meeting_at).toISOString(), meetingAt);
    assert.strictEqual(meetings.some((meeting) => meeting.id === otherMeetingId), false);
  } finally {
    await cleanup({
      userIds: [owner.id, member.id],
      courseIds: [courseId],
      groupIds: [firstGroupId, secondGroupId, otherGroupId]
    });
  }
});
