const express = require('express');
const healthRoutes = require('./health.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/flights', require('./flights.routes'));
router.use('/weather', require('./weather.routes'));
router.use('/airports', require('./airport.routes'));
router.use('/routes', require('./route.routes'));
router.use('/saved-routes', require('./savedRoute.routes'));
router.use('/history', require('./history.routes'));

// Future phases mount here:
// (saved routes / history land here in Phase 6)

module.exports = router;
