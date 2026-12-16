const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { planRoute } = require('../controllers/routes.controller');

const router = express.Router();

router.post('/plan', asyncHandler(planRoute));

module.exports = router;
