const test = require('node:test');
const assert = require('node:assert/strict');
const meetingService = require('../src/services/meetingService');
const meetingRepo = require('../src/data/meetingRepo');

const groupId = '11111111-1111-4111-8111-111111111111';

async function withRepo(stubs, run) {
  const originals = Object.fromEntries(
    Object.keys(stubs).map((name) => [name, meetingRepo[name]])
  );
  Object.assign(meetingRepo, stubs);
  try {
    await run();
  } finally {
    Object.assign(meetingRepo, originals);
  }
}

async function rejectsWithStatus(call, status, message) {
  await assert.rejects(call, (error) =>
    error.status === status && error.message === message
  );
}

test('meetingService upcoming meetings requires a user and delegates for a valid user', async () => {
  const meetings = [{ id: 'meeting-1' }];
  let queriedUser;

  await withRepo({
    findUpcomingMeetingsByUser: async (userId) => {
      queriedUser = userId;
      return meetings;
    }
  }, async () => {
    await assert.rejects(
      meetingService.getUpcomingMeetings(),
      /User ID is required/
    );
    assert.strictEqual(await meetingService.getUpcomingMeetings('user-1'), meetings);
  });

  assert.strictEqual(queriedUser, 'user-1');
});

test('meetingService validates group IDs and meeting timestamps', async () => {
  await rejectsWithStatus(
    meetingService.createMeeting('owner-1', {}),
    400,
    'Invalid or missing group_id'
  );
  await rejectsWithStatus(
    meetingService.createMeeting('owner-1', { group_id: 1 }),
    400,
    'Invalid or missing group_id'
  );
  await rejectsWithStatus(
    meetingService.createMeeting('owner-1', { group_id: 'not-a-uuid' }),
    400,
    'Invalid or missing group_id'
  );
  await rejectsWithStatus(
    meetingService.createMeeting('owner-1', { group_id: groupId }),
    400,
    'Meeting date and time (meeting_at) is required and must be a string'
  );
  await rejectsWithStatus(
    meetingService.createMeeting('owner-1', { group_id: groupId, meeting_at: 1 }),
    400,
    'Meeting date and time (meeting_at) is required and must be a string'
  );
  await rejectsWithStatus(
    meetingService.createMeeting('owner-1', { group_id: groupId, meeting_at: ' ' }),
    400,
    'Meeting date and time (meeting_at) is required and must be a string'
  );
  await rejectsWithStatus(
    meetingService.createMeeting('owner-1', { group_id: groupId, meeting_at: 'not-a-date' }),
    400,
    'Invalid meeting_at date and time format'
  );
  await rejectsWithStatus(
    meetingService.createMeeting('owner-1', {
      group_id: groupId,
      meeting_at: new Date(Date.now() - 60000).toISOString()
    }),
    400,
    'Meeting date and time cannot be in the past'
  );
});

test('meetingService validates location and group ownership', async () => {
  const future = new Date(Date.now() + 60000).toISOString();
  await withRepo({
    findGroupById: async () => ({ id: groupId, owner_id: 'owner-1' })
  }, async () => {
    for (const location of [undefined, 4, '  ']) {
      await rejectsWithStatus(
        meetingService.createMeeting('owner-1', {
          group_id: groupId,
          meeting_at: future,
          location
        }),
        400,
        'Location is required and cannot be empty'
      );
    }
  });

  await withRepo({
    findGroupById: async () => null
  }, async () => {
    await rejectsWithStatus(
      meetingService.createMeeting('owner-1', {
        group_id: groupId,
        meeting_at: future,
        location: 'Library'
      }),
      404,
      'Group not found'
    );
  });

  await withRepo({
    findGroupById: async () => ({ id: groupId, owner_id: 'owner-1' })
  }, async () => {
    for (const userId of [undefined, 'different-user']) {
      await rejectsWithStatus(
        meetingService.createMeeting(userId, {
          group_id: groupId,
          meeting_at: future,
          location: 'Library'
        }),
        403,
        'Forbidden: only the group owner can create meetings'
      );
    }
  });
});

test('meetingService inserts a valid future meeting with normalized values', async () => {
  const future = new Date(Date.now() + 60000).toISOString();
  const created = { id: 'meeting-1' };
  let inserted;
  await withRepo({
    findGroupById: async () => ({ id: groupId, owner_id: 'owner-1' }),
    insertMeeting: async (input) => {
      inserted = input;
      return created;
    }
  }, async () => {
    assert.strictEqual(
      await meetingService.createMeeting('owner-1', {
        group_id: groupId,
        meeting_at: future,
        location: '  Library Room  '
      }),
      created
    );
  });

  assert.deepStrictEqual(inserted, {
    group_id: groupId,
    meeting_at: new Date(future).toISOString(),
    location: 'Library Room'
  });
});
