const express = require('express');
const healthRoutes = require('./health.routes');

const router = express.Router();

router.use('/health', healthRoutes);

// Future phases mount here:
// router.use('/flights', flightRoutes);
// router.use('/weather', weatherRoutes);
// router.use('/routes', routeRoutes);

module.exports = router;
