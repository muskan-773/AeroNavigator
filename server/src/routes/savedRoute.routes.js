const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const {
  createSavedRoute,
  listSavedRoutes,
  deleteSavedRoute,
} = require('../controllers/savedRoutes.controller');

const router = express.Router();

router.post('/', asyncHandler(createSavedRoute));
router.get('/', asyncHandler(listSavedRoutes));
router.delete('/:id', asyncHandler(deleteSavedRoute));

module.exports = router;
