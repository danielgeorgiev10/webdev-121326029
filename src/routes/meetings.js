const express = require('express');
const router = express.Router();
const meetingService = require('../services/meetingService');
const { requireAuth } = require('../middleware/auth');

router.get('/upcoming', requireAuth, async (req, res) => {
  try {
    const userId = req.user.user_id;
    const meetings = await meetingService.getUpcomingMeetings(userId);
    return res.status(200).json(meetings);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user.user_id;
    const createdMeeting = await meetingService.createMeeting(userId, req.body);
    return res.status(201).json(createdMeeting);
  } catch (err) {
    if (err.status && [400, 403, 404].includes(err.status)) {
      return res.status(err.status).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
