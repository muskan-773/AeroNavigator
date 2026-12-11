require('dotenv').config();

const required = (name) => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
};

const parseList = (value = '') =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '4000', 10),
  corsOrigins: parseList(process.env.CORS_ORIGIN || 'http://localhost:5173'),
  mongoUri: process.env.MONGO_URI || '',
  opensky: {
    baseUrl: process.env.OPENSKY_BASE_URL || 'https://opensky-network.org/api',
    // OAuth2 client credentials; anonymous access when both are empty.
    tokenUrl:
      process.env.OPENSKY_TOKEN_URL ||
      'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token',
    clientId: process.env.OPENSKY_CLIENT_ID || '',
    clientSecret: process.env.OPENSKY_CLIENT_SECRET || '',
    // Optional explicit poller cadence override (milliseconds).
    pollIntervalMs: Number(process.env.OPENSKY_POLL_INTERVAL_MS || '') || null,
  },
  openMeteo: {
    baseUrl: process.env.OPEN_METEO_BASE_URL || 'https://api.open-meteo.com/v1',
  },
};

if (env.nodeEnv === 'production') {
  required('PORT');
}

module.exports = env;
