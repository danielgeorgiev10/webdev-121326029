const express = require('express');
const healthService = require('../services/healthService');

const router = express.Router();

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');

  const result = await healthService.checkDatabaseHealth();
  if (result.status === 'ok') {
    return res.status(200).json(result);
  }
  return res.status(503).json(result);
});

module.exports = router;
