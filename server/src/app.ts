import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { optionalAuth, type TokenService } from './auth/auth.js';
import { errorHandler, notFound } from './lib/errors.js';
import type { Realtime } from './realtime/hub.js';
import { authRoutes } from './routes/auth.js';
import { feedRoutes } from './routes/feed.js';
import { postRoutes } from './routes/posts.js';
import { userRoutes } from './routes/users.js';

export interface AppDeps {
  tokens: TokenService;
  realtime: Realtime;
  corsOrigin: string;
  rateLimit?: boolean;
}

export function createApp({ tokens, realtime, corsOrigin, rateLimit = true }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '16kb' }));
  app.use(optionalAuth(tokens));

  app.get('/health', (_req, res) => {
    const db = mongoose.connection.readyState === 1;
    res.status(db ? 200 : 503).json({ status: db ? 'ok' : 'degraded', database: db });
  });

  app.use('/api/auth', authRoutes(tokens, { rateLimit }));
  app.use('/api/users', userRoutes(realtime));
  app.use('/api/posts', postRoutes(realtime));
  app.use('/api', feedRoutes());

  app.use((_req, _res, next) => next(notFound()));
  app.use(errorHandler);
  return app;
}
