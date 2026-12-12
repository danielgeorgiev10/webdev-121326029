const express = require('express');
const router = express.Router();
const groupService = require('../services/groupService');
const { requireAuth } = require('../middleware/auth');

/**
 * GET /api/groups/owned
 * Returns only the groups owned by the currently authenticated user.
 */
router.get('/owned', requireAuth, async (req, res) => {
  try {
    const userId = req.user.user_id;
    const groups = await groupService.getOwnedGroups(userId);
    return res.status(200).json(groups);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
