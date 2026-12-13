import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { createTokenService } from './auth/auth.js';
import { loadConfig } from './config.js';
import { ensureIndexes } from './models/index.js';
import { createRealtime } from './realtime/hub.js';

const config = loadConfig();

await mongoose.connect(config.mongoUrl);
await ensureIndexes();

const tokens = createTokenService(config.jwtSecret, config.jwtTtl);
const http = createServer();
const { io, realtime } = createRealtime(http, tokens, config.corsOrigin);
http.on('request', createApp({ tokens, realtime, corsOrigin: config.corsOrigin }));

http.listen(config.port, () => console.log(`Chirp API on :${config.port}`));

const shutdown = async () => {
  io.close();
  http.close();
  await mongoose.disconnect();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
