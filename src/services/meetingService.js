const meetingRepo = require('../data/meetingRepo');

async function getUpcomingMeetings(userId) {
  if (!userId) {
    throw new Error('User ID is required');
  }
  return await meetingRepo.findUpcomingMeetingsByUser(userId);
}

// Helper for general UUID validation
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function createMeeting(userId, { group_id, meeting_at, location } = {}) {
  // 1. Validate group_id is present and a valid UUID format
  if (!group_id || typeof group_id !== 'string' || !UUID_REGEX.test(group_id)) {
    const err = new Error('Invalid or missing group_id');
    err.status = 400;
    throw err;
  }

  // 2. Validate meeting_at is a non-empty string
  if (!meeting_at || typeof meeting_at !== 'string' || meeting_at.trim() === '') {
    const err = new Error('Meeting date and time (meeting_at) is required and must be a string');
    err.status = 400;
    throw err;
  }

  // 3. Validate meeting_at represents a valid date/time and is not in the past
  const parsedDate = new Date(meeting_at);
  if (isNaN(parsedDate.getTime())) {
    const err = new Error('Invalid meeting_at date and time format');
    err.status = 400;
    throw err;
  }

  if (parsedDate <= new Date()) {
    const err = new Error('Meeting date and time cannot be in the past');
    err.status = 400;
    throw err;
  }

  // 4. Validate location is a non-empty string after trimming whitespace
  if (!location || typeof location !== 'string' || location.trim() === '') {
    const err = new Error('Location is required and cannot be empty');
    err.status = 400;
    throw err;
  }

  // 5. Call meetingRepo.findGroupById(group_id)
  const group = await meetingRepo.findGroupById(group_id);

  // 6. If the group does not exist, produce a 404 error
  if (!group) {
    const err = new Error('Group not found');
    err.status = 404;
    throw err;
  }

  // 7 & 8. Verify that authenticated userId matches group's owner_id
  if (!userId || group.owner_id !== userId) {
    const err = new Error('Forbidden: only the group owner can create meetings');
    err.status = 403;
    throw err;
  }

  // 9. Call meetingRepo.insertMeeting() only after all validations & checks pass
  const createdMeeting = await meetingRepo.insertMeeting({
    group_id,
    meeting_at: parsedDate.toISOString(),
    location: location.trim()
  });

  // 10. Return the created meeting
  return createdMeeting;
}

module.exports = {
  getUpcomingMeetings,
  createMeeting
};
