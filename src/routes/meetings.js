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

module.exports = router;
