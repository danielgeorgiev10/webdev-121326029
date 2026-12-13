const express = require('express');
const router = express.Router();
const groupService = require('../services/groupService');
const { requireAuth } = require('../middleware/auth');

function sendServiceError(res, err, next) {
  if (err.status && [400, 401, 403, 404, 409].includes(err.status)) {
    return res.status(err.status).json({ error: err.message });
  }
  return next(err);
}

/**
 * GET /api/groups/owned
 * Returns only the groups owned by the currently authenticated user.
 */
router.get('/owned', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.user_id;
    const groups = await groupService.getOwnedGroups(userId);
    return res.status(200).json(groups);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

router.get('/open', requireAuth, async (req, res, next) => {
  try {
    const groups = await groupService.searchOpenGroups(req.query);
    return res.status(200).json(groups);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

router.get('/my', requireAuth, async (req, res, next) => {
  try {
    const groups = await groupService.getMyGroups(req.user.user_id);
    return res.status(200).json(groups);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

router.get('/invitations', requireAuth, async (req, res, next) => {
  try {
    const invitations = await groupService.getPendingInvitations(req.user.user_id);
    return res.status(200).json(invitations);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

router.get('/:groupId', requireAuth, async (req, res, next) => {
  try {
    const group = await groupService.getGroupDetails(req.user.user_id, req.params.groupId);
    return res.status(200).json(group);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const group = await groupService.createGroup(req.user.user_id, req.body);
    return res.status(201).json(group);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

router.post('/:groupId/join', requireAuth, async (req, res, next) => {
  try {
    const result = await groupService.joinGroup(req.user.user_id, req.params.groupId);
    return res.status(200).json(result);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

router.post('/:groupId/invitations', requireAuth, async (req, res, next) => {
  try {
    const invitation = await groupService.inviteStudent(
      req.user.user_id,
      req.params.groupId,
      req.body.email
    );
    return res.status(201).json(invitation);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

router.post('/:groupId/invitations/accept', requireAuth, async (req, res, next) => {
  try {
    const result = await groupService.acceptInvitation(req.user.user_id, req.params.groupId);
    return res.status(200).json(result);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

router.post('/:groupId/invitations/decline', requireAuth, async (req, res, next) => {
  try {
    const result = await groupService.declineInvitation(req.user.user_id, req.params.groupId);
    return res.status(200).json(result);
  } catch (err) {
    return sendServiceError(res, err, next);
  }
});

module.exports = router;
