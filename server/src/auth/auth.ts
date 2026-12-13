import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { HttpError } from '../lib/errors.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: Types.ObjectId;
    }
  }
}

export interface TokenService {
  sign(userId: string): string;
  verify(token: string): string;
}

export function createTokenService(secret: string, ttl: string): TokenService {
  return {
    sign: (userId) => jwt.sign({}, secret, { subject: userId, expiresIn: ttl as jwt.SignOptions['expiresIn'] }),
    verify: (token) => {
      const payload = jwt.verify(token, secret);
      if (typeof payload === 'string' || !payload.sub || !Types.ObjectId.isValid(payload.sub)) {
        throw new Error('Invalid token');
      }
      return payload.sub;
    },
  };
}

function bearer(req: Request): string | undefined {
  const header = req.header('authorization');
  return header?.startsWith('Bearer ') ? header.slice(7) : undefined;
}

/** Sets req.userId when a valid token is present; never rejects. */
export const optionalAuth =
  (tokens: TokenService) => (req: Request, _res: Response, next: NextFunction) => {
    const token = bearer(req);
    if (token) {
      try {
        req.userId = new Types.ObjectId(tokens.verify(token));
      } catch {
        /* treated as anonymous */
      }
    }
    next();
  };

export const requireAuth = (req: Request, _res: Response, next: NextFunction) => {
  if (!req.userId) return next(new HttpError(401, 'Please sign in'));
  next();
};
