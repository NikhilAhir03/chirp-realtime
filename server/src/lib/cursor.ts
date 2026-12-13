import { Types } from 'mongoose';
import { HttpError } from './errors.js';

/**
 * Keyset pagination on _id (ObjectIds sort by creation time): stable while new
 * posts arrive, unlike skip/limit which shifts pages under the reader.
 */
export function parseCursor(raw: unknown): Types.ObjectId | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (typeof raw !== 'string' || !Types.ObjectId.isValid(raw)) throw new HttpError(400, 'Invalid cursor');
  return new Types.ObjectId(raw);
}

export function parseLimit(raw: unknown, fallback = 20, max = 50): number {
  const n = Number(raw ?? fallback);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback;
}

export function page<T extends { _id: Types.ObjectId }>(items: T[], limit: number) {
  const hasMore = items.length > limit;
  const data = hasMore ? items.slice(0, limit) : items;
  return { data, nextCursor: hasMore ? String(data[data.length - 1]._id) : null };
}
