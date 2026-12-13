import { Router } from 'express';
import { requireAuth } from '../auth/auth.js';
import { page, parseCursor, parseLimit } from '../lib/cursor.js';
import { asyncHandler } from '../lib/errors.js';
import { presentPosts } from '../lib/present.js';
import { Follow, Notification, Post, User, type PostDoc } from '../models/index.js';

export function feedRoutes() {
  const r = Router();

  // Home timeline: top-level posts from you and the people you follow, newest first.
  r.get(
    '/timeline',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cursor = parseCursor(req.query.cursor);
      const limit = parseLimit(req.query.limit);
      const following = await Follow.find({ follower: req.userId }, { followee: 1 }).lean();
      const authors = [req.userId!, ...following.map((f) => f.followee)];

      const posts = await Post.find({
        author: { $in: authors },
        replyTo: null,
        ...(cursor ? { _id: { $lt: cursor } } : {}),
      })
        .sort({ _id: -1 })
        .limit(limit + 1)
        .lean<PostDoc[]>();

      const { data, nextCursor } = page(posts, limit);
      res.json({ data: await presentPosts(data, req.userId), nextCursor });
    }),
  );

  r.get(
    '/hashtags/:tag',
    asyncHandler(async (req, res) => {
      const cursor = parseCursor(req.query.cursor);
      const limit = parseLimit(req.query.limit);
      const posts = await Post.find({
        hashtags: String(req.params.tag).toLowerCase(),
        ...(cursor ? { _id: { $lt: cursor } } : {}),
      })
        .sort({ _id: -1 })
        .limit(limit + 1)
        .lean<PostDoc[]>();
      const { data, nextCursor } = page(posts, limit);
      res.json({ data: await presentPosts(data, req.userId), nextCursor });
    }),
  );

  r.get(
    '/notifications',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cursor = parseCursor(req.query.cursor);
      const limit = parseLimit(req.query.limit);
      const items = await Notification.find({ recipient: req.userId, ...(cursor ? { _id: { $lt: cursor } } : {}) })
        .sort({ _id: -1 })
        .limit(limit + 1)
        .lean();
      const { data, nextCursor } = page(items, limit);

      const actors = await User.find(
        { _id: { $in: [...new Set(data.map((n) => String(n.actor)))] } },
        { username: 1, displayName: 1 },
      ).lean();
      const byId = new Map(actors.map((a) => [String(a._id), a]));
      const unread = await Notification.countDocuments({ recipient: req.userId, read: false });

      res.json({
        data: data.map((n) => {
          const a = byId.get(String(n.actor));
          return {
            id: String(n._id),
            type: n.type,
            actor: a ? { id: String(a._id), username: a.username, displayName: a.displayName } : null,
            postId: n.post ? String(n.post) : null,
            read: n.read,
            createdAt: n.createdAt,
          };
        }),
        nextCursor,
        unread,
      });
    }),
  );

  r.post(
    '/notifications/read',
    requireAuth,
    asyncHandler(async (req, res) => {
      await Notification.updateMany({ recipient: req.userId, read: false }, { $set: { read: true } });
      res.status(204).end();
    }),
  );

  return r;
}
