const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { getFlights } = require('../controllers/flights.controller');

const router = express.Router();

router.get('/', asyncHandler(getFlights));

module.exports = router;
