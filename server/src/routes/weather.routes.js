const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { getWeather, getWeatherGrid } = require('../controllers/weather.controller');

const router = express.Router();

router.get('/', asyncHandler(getWeather));
router.get('/grid', asyncHandler(getWeatherGrid));

module.exports = router;
