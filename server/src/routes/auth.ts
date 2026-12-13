import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth, type TokenService } from '../auth/auth.js';
import { asyncHandler, HttpError, isDuplicateKey } from '../lib/errors.js';
import { publicUser, User } from '../models/index.js';

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, 'Username must be 3-20 letters, numbers or underscores');

const registerSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(1, 'Display name is required').max(50),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
});

const loginSchema = z.object({
  username: z.string().trim().toLowerCase(),
  password: z.string(),
});

export function authRoutes(tokens: TokenService, opts: { rateLimit: boolean }) {
  const r = Router();
  const limiter = opts.rateLimit
    ? rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false })
    : (_req: unknown, _res: unknown, next: () => void) => next();

  r.post(
    '/register',
    limiter,
    asyncHandler(async (req, res) => {
      const data = registerSchema.parse(req.body);
      try {
        const user = await User.create({
          username: data.username,
          displayName: data.displayName,
          passwordHash: await bcrypt.hash(data.password, 10),
        });
        res.status(201).json({ token: tokens.sign(String(user._id)), user: publicUser(user) });
      } catch (err) {
        if (isDuplicateKey(err)) throw new HttpError(409, 'That username is taken');
        throw err;
      }
    }),
  );

  r.post(
    '/login',
    limiter,
    asyncHandler(async (req, res) => {
      const data = loginSchema.parse(req.body);
      const user = await User.findOne({ username: data.username }).select('+passwordHash');
      // Same message either way, so usernames can't be probed.
      if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) {
        throw new HttpError(401, 'Wrong username or password');
      }
      res.json({ token: tokens.sign(String(user._id)), user: publicUser(user) });
    }),
  );

  r.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = await User.findById(req.userId).lean();
      if (!user) throw new HttpError(401, 'Please sign in');
      res.json({ user: publicUser(user) });
    }),
  );

  return r;
}
