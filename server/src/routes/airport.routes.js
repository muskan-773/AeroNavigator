const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { getAirports } = require('../controllers/airports.controller');

const router = express.Router();

router.get('/', asyncHandler(getAirports));

module.exports = router;
