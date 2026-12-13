import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.js';
import { page, parseCursor, parseLimit } from '../lib/cursor.js';
import { asyncHandler, HttpError, isDuplicateKey, notFound } from '../lib/errors.js';
import { presentPosts } from '../lib/present.js';
import { Follow, Notification, Post, publicUser, User, type PostDoc } from '../models/index.js';
import type { Realtime } from '../realtime/hub.js';

const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(50).optional(),
  bio: z.string().trim().max(160, 'Bio can be at most 160 characters').optional(),
});

export function userRoutes(realtime: Realtime) {
  const r = Router();

  async function findUser(username: string) {
    const user = await User.findOne({ username: username.toLowerCase() }).lean();
    if (!user) throw notFound('User not found');
    return user;
  }

  r.patch(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = profileSchema.parse(req.body);
      await User.updateOne({ _id: req.userId }, { $set: data });
      res.json({ user: publicUser((await User.findById(req.userId).lean())!) });
    }),
  );

  // Who to follow: active accounts you don't follow yet.
  r.get(
    '/suggestions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const following = await Follow.find({ follower: req.userId }, { followee: 1 }).lean();
      const exclude = [req.userId!, ...following.map((f) => f.followee)];
      const users = await User.find({ _id: { $nin: exclude } })
        .sort({ followersCount: -1, postsCount: -1 })
        .limit(5)
        .lean();
      res.json({ data: users.map(publicUser) });
    }),
  );

  r.get(
    '/:username',
    asyncHandler(async (req, res) => {
      const user = await findUser(String(req.params.username));
      const isFollowing = req.userId
        ? Boolean(await Follow.exists({ follower: req.userId, followee: user._id }))
        : false;
      res.json({ user: { ...publicUser(user), isFollowing } });
    }),
  );

  r.get(
    '/:username/posts',
    asyncHandler(async (req, res) => {
      const user = await findUser(String(req.params.username));
      const cursor = parseCursor(req.query.cursor);
      const limit = parseLimit(req.query.limit);
      const posts = await Post.find({ author: user._id, ...(cursor ? { _id: { $lt: cursor } } : {}) })
        .sort({ _id: -1 })
        .limit(limit + 1)
        .lean<PostDoc[]>();
      const { data, nextCursor } = page(posts, limit);
      res.json({ data: await presentPosts(data, req.userId), nextCursor });
    }),
  );

  r.post(
    '/:username/follow',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = await findUser(String(req.params.username));
      if (String(user._id) === String(req.userId)) throw new HttpError(422, "You can't follow yourself");
      try {
        await Follow.create({ follower: req.userId, followee: user._id });
        await Promise.all([
          User.updateOne({ _id: user._id }, { $inc: { followersCount: 1 } }),
          User.updateOne({ _id: req.userId }, { $inc: { followingCount: 1 } }),
        ]);
        const n = await Notification.create({ recipient: user._id, actor: req.userId, type: 'follow' });
        const me = await User.findById(req.userId, { username: 1, displayName: 1 }).lean();
        realtime.notify(String(user._id), {
          id: String(n._id),
          type: 'follow',
          actor: me && { id: String(me._id), username: me.username, displayName: me.displayName },
          postId: null,
          read: false,
          createdAt: n.createdAt,
        });
      } catch (err) {
        if (!isDuplicateKey(err)) throw err; // already following
      }
      res.json({ user: { ...publicUser((await User.findById(user._id).lean())!), isFollowing: true } });
    }),
  );

  r.delete(
    '/:username/follow',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = await findUser(String(req.params.username));
      const { deletedCount } = await Follow.deleteOne({ follower: req.userId, followee: user._id });
      if (deletedCount) {
        await Promise.all([
          User.updateOne({ _id: user._id }, { $inc: { followersCount: -1 } }),
          User.updateOne({ _id: req.userId }, { $inc: { followingCount: -1 } }),
        ]);
      }
      res.json({ user: { ...publicUser((await User.findById(user._id).lean())!), isFollowing: false } });
    }),
  );

  return r;
}
