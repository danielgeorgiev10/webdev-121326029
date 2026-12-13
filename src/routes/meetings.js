const express = require('express');
const router = express.Router();
const meetingService = require('../services/meetingService');
const { requireAuth } = require('../middleware/auth');

router.get('/upcoming', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.user_id;
    const meetings = await meetingService.getUpcomingMeetings(userId);
    return res.status(200).json(meetings);
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.user_id;
    const createdMeeting = await meetingService.createMeeting(userId, req.body);
    return res.status(201).json(createdMeeting);
  } catch (err) {
    if (err.status && [400, 403, 404].includes(err.status)) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

module.exports = router;
