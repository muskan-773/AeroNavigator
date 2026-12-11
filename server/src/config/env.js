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
    username: process.env.OPENSKY_USERNAME || '',
    password: process.env.OPENSKY_PASSWORD || '',
  },
};

if (env.nodeEnv === 'production') {
  required('PORT');
}

module.exports = env;
