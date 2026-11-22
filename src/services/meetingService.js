const meetingRepo = require('../data/meetingRepo');

async function getUpcomingMeetings(userId) {
  if (!userId) {
    throw new Error('User ID is required');
  }
  return await meetingRepo.findUpcomingMeetingsByUser(userId);
}

module.exports = {
  getUpcomingMeetings
};
