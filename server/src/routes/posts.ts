import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.js';
import { page, parseCursor, parseLimit } from '../lib/cursor.js';
import { asyncHandler, HttpError, isDuplicateKey, notFound } from '../lib/errors.js';
import { presentPost, presentPosts } from '../lib/present.js';
import { extractHashtags, extractMentions, MAX_POST_LENGTH, visibleLength } from '../lib/text.js';
import { Like, Notification, NOTIFICATION_TYPES, Post, User, type PostDoc } from '../models/index.js';

type NotificationType = (typeof NOTIFICATION_TYPES)[number];
import type { Realtime } from '../realtime/hub.js';

const createSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Write something first')
    .refine((t) => visibleLength(t) <= MAX_POST_LENGTH, `Posts can be at most ${MAX_POST_LENGTH} characters`),
  replyTo: z
    .string()
    .refine((v) => Types.ObjectId.isValid(v), 'Invalid post id')
    .optional()
    .nullable(),
});

export function postRoutes(realtime: Realtime) {
  const r = Router();

  async function notify(recipient: Types.ObjectId, actor: Types.ObjectId, type: NotificationType, post?: Types.ObjectId) {
    if (String(recipient) === String(actor)) return; // no notifications about yourself
    const n = await Notification.create({ recipient, actor, type, post: post ?? null });
    const a = await User.findById(actor, { username: 1, displayName: 1 }).lean();
    realtime.notify(String(recipient), {
      id: String(n._id),
      type,
      actor: a && { id: String(a._id), username: a.username, displayName: a.displayName },
      postId: post ? String(post) : null,
      read: false,
      createdAt: n.createdAt,
    });
  }

  async function broadcastStats(postId: Types.ObjectId) {
    const p = await Post.findById(postId, { likeCount: 1, replyCount: 1 }).lean();
    if (p) realtime.postStats(String(postId), { likeCount: p.likeCount, replyCount: p.replyCount });
  }

  r.post(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = createSchema.parse(req.body);
      const me = req.userId!;

      let parent: PostDoc | null = null;
      if (data.replyTo) {
        parent = await Post.findById(data.replyTo).lean<PostDoc>();
        if (!parent) throw notFound('The post you are replying to was deleted');
      }

      const mentions = extractMentions(data.text);
      const post = await Post.create({
        author: me,
        text: data.text,
        replyTo: parent?._id ?? null,
        mentions,
        hashtags: extractHashtags(data.text),
      });
      await User.updateOne({ _id: me }, { $inc: { postsCount: 1 } });

      if (parent) {
        await Post.updateOne({ _id: parent._id }, { $inc: { replyCount: 1 } });
        await notify(parent.author as Types.ObjectId, me, 'reply', post._id);
        await broadcastStats(parent._id);
      }
      if (mentions.length) {
        const mentioned = await User.find({ username: { $in: mentions } }, { _id: 1 }).lean();
        await Promise.all(
          mentioned
            .filter((u) => !parent || String(u._id) !== String(parent.author))
            .map((u) => notify(u._id, me, 'mention', post._id)),
        );
      }

      const view = await presentPost(post._id, me);
      if (!parent) await realtime.newPost(String(me), view);
      res.status(201).json({ post: view });
    }),
  );

  r.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const post = await presentPost(String(req.params.id), req.userId);
      if (!post) throw notFound('Post not found');
      res.json({ post });
    }),
  );

  // Replies, oldest first (reads like a conversation).
  r.get(
    '/:id/replies',
    asyncHandler(async (req, res) => {
      const cursor = parseCursor(req.query.cursor);
      const limit = parseLimit(req.query.limit);
      const replies = await Post.find({ replyTo: String(req.params.id), ...(cursor ? { _id: { $gt: cursor } } : {}) })
        .sort({ _id: 1 })
        .limit(limit + 1)
        .lean<PostDoc[]>();
      const { data, nextCursor } = page(replies, limit);
      res.json({ data: await presentPosts(data, req.userId), nextCursor });
    }),
  );

  r.delete(
    '/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const post = await Post.findById(String(req.params.id)).lean<PostDoc>();
      if (!post) throw notFound('Post not found');
      if (String(post.author) !== String(req.userId)) throw new HttpError(403, 'You can only delete your own posts');

      await Promise.all([
        Post.deleteOne({ _id: post._id }),
        Like.deleteMany({ post: post._id }),
        Notification.deleteMany({ post: post._id }),
        User.updateOne({ _id: req.userId }, { $inc: { postsCount: -1 } }),
      ]);
      if (post.replyTo) {
        await Post.updateOne({ _id: post.replyTo }, { $inc: { replyCount: -1 } });
        await broadcastStats(post.replyTo as Types.ObjectId);
      }
      res.status(204).end();
    }),
  );

  r.post(
    '/:id/like',
    requireAuth,
    asyncHandler(async (req, res) => {
      const post = await Post.findById(String(req.params.id), { author: 1 }).lean();
      if (!post) throw notFound('Post not found');
      try {
        await Like.create({ user: req.userId, post: post._id });
        await Post.updateOne({ _id: post._id }, { $inc: { likeCount: 1 } });
        await notify(post.author as Types.ObjectId, req.userId!, 'like', post._id);
        await broadcastStats(post._id);
      } catch (err) {
        if (!isDuplicateKey(err)) throw err; // already liked: liking is idempotent
      }
      res.json({ post: await presentPost(post._id, req.userId) });
    }),
  );

  r.delete(
    '/:id/like',
    requireAuth,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const { deletedCount } = await Like.deleteOne({ user: req.userId, post: id });
      if (deletedCount) {
        await Post.updateOne({ _id: id }, { $inc: { likeCount: -1 } });
        await broadcastStats(new Types.ObjectId(id));
      }
      const post = await presentPost(id, req.userId);
      if (!post) throw notFound('Post not found');
      res.json({ post });
    }),
  );

  return r;
}
