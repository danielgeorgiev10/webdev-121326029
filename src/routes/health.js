const express = require('express');
const healthService = require('../services/healthService');

const router = express.Router();

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');

  const result = await healthService.checkDatabaseHealth();
  return res.status(result.status === 'ok' ? 200 : 503).json(result);
});

module.exports = router;
