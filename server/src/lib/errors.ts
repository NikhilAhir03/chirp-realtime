import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Not found') => new HttpError(404, what);

/** Wraps async route handlers so rejected promises reach the error handler. */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(422).json({
      message: err.issues[0]?.message ?? 'Invalid input',
      errors: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ message: err.message, ...(err.details ? { details: err.details } : {}) });
    return;
  }
  // Malformed ObjectId in a URL parameter.
  if (err?.name === 'CastError') {
    res.status(404).json({ message: 'Not found' });
    return;
  }
  console.error(err);
  res.status(500).json({ message: 'Something went wrong' });
};

/** True for MongoDB duplicate-key errors (unique index violations). */
export const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;
