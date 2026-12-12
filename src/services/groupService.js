const groupRepo = require('../data/groupRepo');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function serviceError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function validateUuid(value, fieldName) {
  if (!value || typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw serviceError(400, `Invalid or missing ${fieldName}`);
  }
}

async function createGroup(userId, {
  name,
  description,
  course_id,
  max_capacity
} = {}) {
  if (!userId) {
    throw serviceError(401, 'Authentication is required');
  }

  if (!name || typeof name !== 'string' || name.trim() === '') {
    throw serviceError(400, 'Group name is required');
  }

  if (!description || typeof description !== 'string' || description.trim() === '') {
    throw serviceError(400, 'Group description is required');
  }

  validateUuid(course_id, 'course_id');

  if (!Number.isInteger(max_capacity) || max_capacity < 1) {
    throw serviceError(400, 'Maximum capacity must be a positive integer');
  }

  const course = await groupRepo.findCourseById(course_id);
  if (!course) {
    throw serviceError(404, 'Course not found');
  }

  return groupRepo.createGroupWithOwner({
    name: name.trim(),
    description: description.trim(),
    course_id,
    owner_id: userId,
    max_capacity
  });
}

async function searchOpenGroups({ course = '', name = '' } = {}) {
  if (course !== undefined && typeof course !== 'string') {
    throw serviceError(400, 'Course search must be a string');
  }

  if (name !== undefined && typeof name !== 'string') {
    throw serviceError(400, 'Group name search must be a string');
  }

  return groupRepo.searchOpenGroups({ course, name });
}

async function getGroupDetails(userId, groupId) {
  if (!userId) {
    throw serviceError(401, 'Authentication is required');
  }
  validateUuid(groupId, 'group_id');

  const group = await groupRepo.findGroupWithCapacity(groupId);
  if (!group) {
    throw serviceError(404, 'Group not found');
  }

  return {
    ...group,
    is_owner: group.owner_id === userId
  };
}

async function getMyGroups(userId) {
  if (!userId) {
    throw serviceError(401, 'Authentication is required');
  }

  const groups = await groupRepo.findMyGroups(userId);
  return groups.map((group) => ({
    ...group,
    is_owner: group.owner_id === userId
  }));
}

async function joinGroup(userId, groupId) {
  if (!userId) {
    throw serviceError(401, 'Authentication is required');
  }
  validateUuid(groupId, 'group_id');

  const result = await groupRepo.joinGroup(userId, groupId);

  if (result.status === 'not_found') {
    throw serviceError(404, 'Group not found');
  }
  if (result.status === 'already_member') {
    throw serviceError(409, 'You are already a member of this group');
  }
  if (result.status === 'invitation_pending') {
    throw serviceError(409, 'You already have a pending invitation to this group');
  }
  if (result.status === 'full') {
    throw serviceError(409, 'This study group is full');
  }

  return { joined: true };
}

async function inviteStudent(userId, groupId, email) {
  if (!userId) {
    throw serviceError(401, 'Authentication is required');
  }
  validateUuid(groupId, 'group_id');

  if (!email || typeof email !== 'string' || email.trim() === '') {
    throw serviceError(400, 'Student email is required');
  }

  const group = await groupRepo.findGroupWithCapacity(groupId);
  if (!group) {
    throw serviceError(404, 'Group not found');
  }
  if (group.owner_id !== userId) {
    throw serviceError(403, 'Only the group owner can send invitations');
  }

  const invitedUser = await groupRepo.findUserByEmail(email.trim().toLowerCase());
  if (!invitedUser) {
    throw serviceError(404, 'Student not found');
  }
  if (invitedUser.id === userId) {
    throw serviceError(400, 'The group owner cannot invite themselves');
  }

  const membership = await groupRepo.findMembership(invitedUser.id, groupId);
  if (membership?.status === 'active') {
    throw serviceError(409, 'This student is already a member of the group');
  }
  if (membership?.status === 'pending') {
    throw serviceError(409, 'This student already has a pending invitation');
  }

  const invitation = await groupRepo.createInvitation(groupId, invitedUser.id);
  if (!invitation) {
    throw serviceError(409, 'The invitation could not be created');
  }

  return invitation;
}

async function getPendingInvitations(userId) {
  if (!userId) {
    throw serviceError(401, 'Authentication is required');
  }
  return groupRepo.findPendingInvitations(userId);
}

async function acceptInvitation(userId, groupId) {
  if (!userId) {
    throw serviceError(401, 'Authentication is required');
  }
  validateUuid(groupId, 'group_id');

  const result = await groupRepo.acceptInvitation(userId, groupId);
  if (result.status === 'not_found') {
    throw serviceError(404, 'Pending invitation not found');
  }
  if (result.status === 'full') {
    throw serviceError(409, 'This study group is full');
  }

  return { accepted: true };
}

async function declineInvitation(userId, groupId) {
  if (!userId) {
    throw serviceError(401, 'Authentication is required');
  }
  validateUuid(groupId, 'group_id');

  const declined = await groupRepo.declineInvitation(userId, groupId);
  if (!declined) {
    throw serviceError(404, 'Pending invitation not found');
  }

  return { declined: true };
}

/**
 * Retrieves all study groups owned by the specified user.
 * @param {string} userId - The UUID of the user.
 * @returns {Promise<Array>} - Array of groups.
 */
async function getOwnedGroups(userId) {
  if (!userId) {
    throw new Error('User ID is required');
  }
  return await groupRepo.findGroupsByOwner(userId);
}

module.exports = {
  createGroup,
  searchOpenGroups,
  getGroupDetails,
  getMyGroups,
  joinGroup,
  inviteStudent,
  getPendingInvitations,
  acceptInvitation,
  declineInvitation,
  getOwnedGroups
};
