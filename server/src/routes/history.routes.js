const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const {
  recordHistory,
  listHistory,
  clearHistory,
} = require('../controllers/history.controller');

const router = express.Router();

router.post('/', asyncHandler(recordHistory));
router.get('/', asyncHandler(listHistory));
router.delete('/', asyncHandler(clearHistory));

module.exports = router;
