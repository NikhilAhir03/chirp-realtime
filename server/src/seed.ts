/**
 * Demo data so a fresh install doesn't start empty:
 *   npm run seed            (uses MONGO_URL)
 * Creates a few accounts (password: password123), follows, posts, likes and replies.
 * Safe to run twice: it skips users that already exist.
 */
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { loadConfig } from './config.js';
import { ensureIndexes, Follow, Like, Post, User } from './models/index.js';
import { extractHashtags, extractMentions } from './lib/text.js';

const people = [
  { username: 'priya', displayName: 'Priya Sharma', bio: 'Backend dev. Coffee, queues and clean APIs.' },
  { username: 'arjun', displayName: 'Arjun Mehta', bio: 'Frontend at heart. Shipping React things.' },
  { username: 'sara', displayName: 'Sara Khan', bio: 'DevOps. If it is not monitored, it is not in production.' },
];

const posts: [string, string][] = [
  ['priya', 'Rewrote our job queue with retries and backoff today. Fewer 3am pages already. #nodejs #backend'],
  ['arjun', 'Hot take: most global state should just be server state with a good cache. #react'],
  ['sara', 'Reminder: test your backups by actually restoring them. #devops'],
  ['priya', 'Keyset pagination > offset pagination for feeds. Pages stay stable while new posts arrive. #mongodb'],
  ['arjun', '@priya agreed on the queue work, the dashboard is so much calmer now'],
];

const config = loadConfig();
await mongoose.connect(config.mongoUrl);
await ensureIndexes();

const passwordHash = await bcrypt.hash('password123', 10);
const ids: Record<string, mongoose.Types.ObjectId> = {};
let created = 0;
for (const p of people) {
  const existing = await User.findOne({ username: p.username });
  if (existing) {
    ids[p.username] = existing._id;
    continue;
  }
  ids[p.username] = (await User.create({ ...p, passwordHash }))._id;
  created++;
}

if (created === people.length) {
  for (const [a, b] of [['priya', 'arjun'], ['arjun', 'priya'], ['sara', 'priya'], ['arjun', 'sara']]) {
    await Follow.create({ follower: ids[a], followee: ids[b] });
    await User.updateOne({ _id: ids[a] }, { $inc: { followingCount: 1 } });
    await User.updateOne({ _id: ids[b] }, { $inc: { followersCount: 1 } });
  }
  const postIds: mongoose.Types.ObjectId[] = [];
  for (const [author, text] of posts) {
    const post = await Post.create({ author: ids[author], text, hashtags: extractHashtags(text), mentions: extractMentions(text) });
    await User.updateOne({ _id: ids[author] }, { $inc: { postsCount: 1 } });
    postIds.push(post._id);
  }
  for (const [user, i] of [['arjun', 0], ['sara', 0], ['priya', 1], ['priya', 2], ['arjun', 3]] as const) {
    await Like.create({ user: ids[user], post: postIds[i] });
    await Post.updateOne({ _id: postIds[i] }, { $inc: { likeCount: 1 } });
  }
  console.log(`Seeded ${people.length} users and ${posts.length} posts (password: password123).`);
} else {
  console.log('Demo users already exist; nothing to do.');
}

await mongoose.disconnect();
