const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');

const env = require('./config/env');
const createApp = require('./app');
const { initSocket } = require('./sockets');
const poller = require('./services/flightPoller.service');

async function connectDatabase() {
  if (!env.mongoUri) {
    console.warn('[db] MONGO_URI not set — persistence endpoints will return 503');
    return;
  }
  mongoose.set('strictQuery', true);
  try {
    await mongoose.connect(env.mongoUri);
    console.log('[db] connected to MongoDB');
  } catch (err) {
    // Degrade instead of dying: flights/weather/planning still work, and
    // persistence endpoints surface a clean 503 via the service guard.
    console.warn(`[db] connection failed, running without persistence: ${err.message}`);
  }
}

async function main() {
  const app = createApp();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: { origin: env.corsOrigins, credentials: true },
  });
  app.set('io', io); // controllers/services can reach io via req.app.get('io')

  initSocket(io);
  poller.start(io);

  await connectDatabase();

  server.listen(env.port, () => {
    console.log(`[server] AeroNavigator API listening on :${env.port} (${env.nodeEnv})`);
    console.log(`[server] CORS origins: ${env.corsOrigins.join(', ')}`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received — shutting down`);
    poller.stop();
    io.close();
    server.close(() => process.exit(0));
    await mongoose.connection.close().catch(() => {});
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  // Defense in depth: route handlers are wrapped with asyncHandler, but if an
  // unhandled rejection ever escapes anyway, log it rather than crash-looping
  // a single-process deployment.
  process.on('unhandledRejection', (reason) => {
    console.error('[server] unhandled rejection:', reason);
  });
}

main().catch((err) => {
  console.error('[server] fatal startup error:', err);
  process.exit(1);
});
