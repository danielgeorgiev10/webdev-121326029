const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const authService = require('../services/authService');
const groupService = require('../services/groupService');
const meetingService = require('../services/meetingService');
const modelClient = require('../services/modelClient');
const { createStudyAssistantService } = require('../services/studyAssistantService');
const { projectTools, createProjectToolHandlers } = require('../../mcp-server/projectTools');

const studyAssistantService = createStudyAssistantService({
  modelClient,
  toolDefinitions: projectTools,
  createToolHandlers: (token) => createProjectToolHandlers({
    authService,
    groupService,
    meetingService,
    token
  })
});

router.post('/ask', requireAuth, async (req, res, next) => {
  try {
    const result = await studyAssistantService.answerQuestion(
      req.cookies?.sessionId,
      req.body?.question
    );
    return res.status(200).json(result);
  } catch (error) {
    if (error.status && [400, 401, 503].includes(error.status)) {
      return res.status(error.status).json({
        error: error.message,
        code: typeof error.code === 'string' ? error.code : 'UNCLASSIFIED',
        httpStatus: Number.isInteger(error.httpStatus) ? error.httpStatus : undefined,
        round: Number.isInteger(error.round) ? error.round : undefined,
        thoughtSignaturePresent: typeof error.thoughtSignaturePresent === 'boolean'
          ? error.thoughtSignaturePresent
          : undefined,
        functionCallHasThoughtSignature: typeof error.functionCallHasThoughtSignature === 'boolean'
          ? error.functionCallHasThoughtSignature
          : undefined,
        providerReason: typeof error.providerReason === 'string'
          ? error.providerReason
          : undefined
      });
    }
    return next(error);
  }
});

module.exports = router;
