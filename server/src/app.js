const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const env = require('./config/env');
const routes = require('./routes');
const { apiLimiter } = require('./middleware/rateLimiter');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();

  // Render terminates TLS at its edge; trust one proxy hop so req.ip and any
  // future rate-limit keying see the real client address.
  app.set('trust proxy', 1);

  // Sensible secure headers for a JSON API; Socket.IO script assets are
  // served from the client origin, so default CSP is fine here.
  app.use(helmet());

  if (env.nodeEnv !== 'test') {
    app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
  }

  app.use(cors({ origin: env.corsOrigins, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (req, res) => res.json({ name: 'AeroNavigator API', docs: '/api/health' }));

  app.use('/api', apiLimiter, routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
