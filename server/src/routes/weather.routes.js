const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { getWeather } = require('../controllers/weather.controller');

const router = express.Router();

router.get('/', asyncHandler(getWeather));

module.exports = router;
