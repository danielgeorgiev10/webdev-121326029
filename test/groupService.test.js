const test = require('node:test');
const assert = require('node:assert/strict');
const groupService = require('../src/services/groupService');
const groupRepo = require('../src/data/groupRepo');

const userId = '11111111-1111-4111-8111-111111111111';
const groupId = '22222222-2222-4222-8222-222222222222';
const courseId = '33333333-3333-4333-8333-333333333333';
const validGroupInput = {
  name: ' Study Group ',
  description: ' Weekly meeting ',
  course_id: courseId,
  max_capacity: 5
};

async function withRepo(stubs, run) {
  const originals = Object.fromEntries(
    Object.keys(stubs).map((name) => [name, groupRepo[name]])
  );
  Object.assign(groupRepo, stubs);
  try {
    await run();
  } finally {
    Object.assign(groupRepo, originals);
  }
}

async function rejectsWithStatus(call, status, message) {
  await assert.rejects(call, (error) =>
    error.status === status && error.message === message
  );
}

test('groupService createGroup validates required fields, IDs and capacity', async () => {
  await rejectsWithStatus(
    groupService.createGroup(null, validGroupInput),
    401,
    'Authentication is required'
  );

  for (const name of [undefined, 7, '  ']) {
    await rejectsWithStatus(
      groupService.createGroup(userId, { ...validGroupInput, name }),
      400,
      'Group name is required'
    );
  }
  for (const description of [undefined, 7, '  ']) {
    await rejectsWithStatus(
      groupService.createGroup(userId, { ...validGroupInput, description }),
      400,
      'Group description is required'
    );
  }
  for (const course_id of [undefined, 7, 'not-a-uuid']) {
    await rejectsWithStatus(
      groupService.createGroup(userId, { ...validGroupInput, course_id }),
      400,
      'Invalid or missing course_id'
    );
  }
  for (const max_capacity of [undefined, 0, 1.5]) {
    await rejectsWithStatus(
      groupService.createGroup(userId, { ...validGroupInput, max_capacity }),
      400,
      'Maximum capacity must be a positive integer'
    );
  }

  await withRepo({ findCourseById: async () => null }, async () => {
    await rejectsWithStatus(
      groupService.createGroup(userId, validGroupInput),
      404,
      'Course not found'
    );
  });

  const created = { id: groupId };
  let inserted;
  await withRepo({
    findCourseById: async (id) => ({ id }),
    createGroupWithOwner: async (input) => {
      inserted = input;
      return created;
    }
  }, async () => {
    assert.strictEqual(await groupService.createGroup(userId, validGroupInput), created);
  });
  assert.deepStrictEqual(inserted, {
    name: 'Study Group',
    description: 'Weekly meeting',
    course_id: courseId,
    owner_id: userId,
    max_capacity: 5
  });
});

test('groupService searchOpenGroups validates filters and delegates valid searches', async () => {
  await rejectsWithStatus(
    groupService.searchOpenGroups({ course: 4 }),
    400,
    'Course search must be a string'
  );
  await rejectsWithStatus(
    groupService.searchOpenGroups({ name: 4 }),
    400,
    'Group name search must be a string'
  );

  let filters;
  const groups = [{ id: groupId }];
  await withRepo({
    searchOpenGroups: async (input) => {
      filters = input;
      return groups;
    }
  }, async () => {
    assert.strictEqual(
      await groupService.searchOpenGroups({ course: 'BIO', name: 'Lab' }),
      groups
    );
    assert.deepStrictEqual(await groupService.searchOpenGroups(), groups);
  });
  assert.deepStrictEqual(filters, { course: '', name: '' });
});

test('groupService getGroupDetails validates access and annotates ownership', async () => {
  await rejectsWithStatus(
    groupService.getGroupDetails(null, groupId),
    401,
    'Authentication is required'
  );
  await rejectsWithStatus(
    groupService.getGroupDetails(userId, 8),
    400,
    'Invalid or missing group_id'
  );
  await withRepo({ findGroupWithCapacity: async () => null }, async () => {
    await rejectsWithStatus(
      groupService.getGroupDetails(userId, groupId),
      404,
      'Group not found'
    );
  });

  const group = { id: groupId, owner_id: userId };
  await withRepo({ findGroupWithCapacity: async () => group }, async () => {
    assert.deepStrictEqual(
      await groupService.getGroupDetails(userId, groupId),
      { ...group, is_owner: true }
    );
    assert.deepStrictEqual(
      await groupService.getGroupDetails('another-user', groupId),
      { ...group, is_owner: false }
    );
  });
});

test('groupService getMyGroups requires a user and marks each ownership state', async () => {
  await rejectsWithStatus(
    groupService.getMyGroups(),
    401,
    'Authentication is required'
  );

  await withRepo({
    findMyGroups: async () => [
      { id: 'owned', owner_id: userId },
      { id: 'joined', owner_id: 'another-user' }
    ]
  }, async () => {
    assert.deepStrictEqual(await groupService.getMyGroups(userId), [
      { id: 'owned', owner_id: userId, is_owner: true },
      { id: 'joined', owner_id: 'another-user', is_owner: false }
    ]);
  });
});

test('groupService joinGroup maps repository outcomes and accepts a successful join', async () => {
  await rejectsWithStatus(
    groupService.joinGroup(null, groupId),
    401,
    'Authentication is required'
  );
  await rejectsWithStatus(
    groupService.joinGroup(userId, 'invalid'),
    400,
    'Invalid or missing group_id'
  );

  for (const [status, message] of [
    ['not_found', 'Group not found'],
    ['already_member', 'You are already a member of this group'],
    ['invitation_pending', 'You already have a pending invitation to this group'],
    ['full', 'This study group is full']
  ]) {
    await withRepo({ joinGroup: async () => ({ status }) }, async () => {
      await rejectsWithStatus(
        groupService.joinGroup(userId, groupId),
        status === 'not_found' ? 404 : 409,
        message
      );
    });
  }

  await withRepo({ joinGroup: async () => ({ status: 'joined' }) }, async () => {
    assert.deepStrictEqual(await groupService.joinGroup(userId, groupId), { joined: true });
  });
});

test('groupService inviteStudent validates owner, invitee and membership states', async () => {
  await rejectsWithStatus(
    groupService.inviteStudent(null, groupId, 'student@example.com'),
    401,
    'Authentication is required'
  );
  await rejectsWithStatus(
    groupService.inviteStudent(userId, 'invalid', 'student@example.com'),
    400,
    'Invalid or missing group_id'
  );
  for (const email of [undefined, 3, '  ']) {
    await rejectsWithStatus(
      groupService.inviteStudent(userId, groupId, email),
      400,
      'Student email is required'
    );
  }

  await withRepo({ findGroupWithCapacity: async () => null }, async () => {
    await rejectsWithStatus(
      groupService.inviteStudent(userId, groupId, 'student@example.com'),
      404,
      'Group not found'
    );
  });
  await withRepo({
    findGroupWithCapacity: async () => ({ owner_id: 'another-user' })
  }, async () => {
    await rejectsWithStatus(
      groupService.inviteStudent(userId, groupId, 'student@example.com'),
      403,
      'Only the group owner can send invitations'
    );
  });
  await withRepo({
    findGroupWithCapacity: async () => ({ owner_id: userId }),
    findUserByEmail: async (email) => {
      assert.strictEqual(email, 'student@example.com');
      return null;
    }
  }, async () => {
    await rejectsWithStatus(
      groupService.inviteStudent(userId, groupId, ' Student@Example.com '),
      404,
      'Student not found'
    );
  });
  await withRepo({
    findGroupWithCapacity: async () => ({ owner_id: userId }),
    findUserByEmail: async () => ({ id: userId })
  }, async () => {
    await rejectsWithStatus(
      groupService.inviteStudent(userId, groupId, 'owner@example.com'),
      400,
      'The group owner cannot invite themselves'
    );
  });

  for (const [status, message] of [
    ['active', 'This student is already a member of the group'],
    ['pending', 'This student already has a pending invitation']
  ]) {
    await withRepo({
      findGroupWithCapacity: async () => ({ owner_id: userId }),
      findUserByEmail: async () => ({ id: 'student-1' }),
      findMembership: async () => ({ status })
    }, async () => {
      await rejectsWithStatus(
        groupService.inviteStudent(userId, groupId, 'student@example.com'),
        409,
        message
      );
    });
  }

  await withRepo({
    findGroupWithCapacity: async () => ({ owner_id: userId }),
    findUserByEmail: async () => ({ id: 'student-1' }),
    findMembership: async () => ({ status: 'declined' }),
    createInvitation: async () => null
  }, async () => {
    await rejectsWithStatus(
      groupService.inviteStudent(userId, groupId, 'student@example.com'),
      409,
      'The invitation could not be created'
    );
  });

  const invitation = { id: 'invitation-1' };
  let invited;
  await withRepo({
    findGroupWithCapacity: async () => ({ owner_id: userId }),
    findUserByEmail: async () => ({ id: 'student-1' }),
    findMembership: async () => null,
    createInvitation: async (...args) => {
      invited = args;
      return invitation;
    }
  }, async () => {
    assert.strictEqual(
      await groupService.inviteStudent(userId, groupId, 'student@example.com'),
      invitation
    );
  });
  assert.deepStrictEqual(invited, [groupId, 'student-1']);
});

test('groupService pending invitations requires a user and delegates', async () => {
  await rejectsWithStatus(
    groupService.getPendingInvitations(),
    401,
    'Authentication is required'
  );

  const invitations = [{ id: 'invitation-1' }];
  let queriedUser;
  await withRepo({
    findPendingInvitations: async (id) => {
      queriedUser = id;
      return invitations;
    }
  }, async () => {
    assert.strictEqual(await groupService.getPendingInvitations(userId), invitations);
  });
  assert.strictEqual(queriedUser, userId);
});

test('groupService acceptInvitation handles missing, full and accepted outcomes', async () => {
  await rejectsWithStatus(
    groupService.acceptInvitation(null, groupId),
    401,
    'Authentication is required'
  );
  await rejectsWithStatus(
    groupService.acceptInvitation(userId, 'invalid'),
    400,
    'Invalid or missing group_id'
  );

  await withRepo({ acceptInvitation: async () => ({ status: 'not_found' }) }, async () => {
    await rejectsWithStatus(
      groupService.acceptInvitation(userId, groupId),
      404,
      'Pending invitation not found'
    );
  });
  await withRepo({ acceptInvitation: async () => ({ status: 'full' }) }, async () => {
    await rejectsWithStatus(
      groupService.acceptInvitation(userId, groupId),
      409,
      'This study group is full'
    );
  });
  await withRepo({ acceptInvitation: async () => ({ status: 'accepted' }) }, async () => {
    assert.deepStrictEqual(
      await groupService.acceptInvitation(userId, groupId),
      { accepted: true }
    );
  });
});

test('groupService declineInvitation handles missing and successful declines', async () => {
  await rejectsWithStatus(
    groupService.declineInvitation(null, groupId),
    401,
    'Authentication is required'
  );
  await rejectsWithStatus(
    groupService.declineInvitation(userId, 'invalid'),
    400,
    'Invalid or missing group_id'
  );
  await withRepo({ declineInvitation: async () => null }, async () => {
    await rejectsWithStatus(
      groupService.declineInvitation(userId, groupId),
      404,
      'Pending invitation not found'
    );
  });
  await withRepo({ declineInvitation: async () => ({ id: 'invitation-1' }) }, async () => {
    assert.deepStrictEqual(
      await groupService.declineInvitation(userId, groupId),
      { declined: true }
    );
  });
});

test('groupService getOwnedGroups requires a user and delegates for valid users', async () => {
  await assert.rejects(groupService.getOwnedGroups(), /User ID is required/);

  const groups = [{ id: groupId }];
  let queriedUser;
  await withRepo({
    findGroupsByOwner: async (id) => {
      queriedUser = id;
      return groups;
    }
  }, async () => {
    assert.strictEqual(await groupService.getOwnedGroups(userId), groups);
  });
  assert.strictEqual(queriedUser, userId);
});
