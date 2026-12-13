import { model, Schema, Types, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    bio: { type: String, default: '' },
    followersCount: { type: Number, default: 0 },
    followingCount: { type: Number, default: 0 },
    postsCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

const followSchema = new Schema(
  {
    follower: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    followee: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
// One follow per pair; the second index serves "who follows X" lookups.
followSchema.index({ follower: 1, followee: 1 }, { unique: true });
followSchema.index({ followee: 1, follower: 1 });

const postSchema = new Schema(
  {
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true },
    replyTo: { type: Schema.Types.ObjectId, ref: 'Post', default: null },
    mentions: [{ type: String }],
    hashtags: [{ type: String }],
    likeCount: { type: Number, default: 0 },
    replyCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);
// Timeline: posts by a set of authors, newest first.
postSchema.index({ author: 1, _id: -1 });
postSchema.index({ replyTo: 1, _id: 1 });
postSchema.index({ hashtags: 1, _id: -1 });

const likeSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    post: { type: Schema.Types.ObjectId, ref: 'Post', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
likeSchema.index({ user: 1, post: 1 }, { unique: true });

export const NOTIFICATION_TYPES = ['like', 'reply', 'follow', 'mention'] as const;

const notificationSchema = new Schema(
  {
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    post: { type: Schema.Types.ObjectId, ref: 'Post', default: null },
    read: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ recipient: 1, _id: -1 });

export const User = model('User', userSchema);
export const Follow = model('Follow', followSchema);
export const Post = model('Post', postSchema);
export const Like = model('Like', likeSchema);
export const Notification = model('Notification', notificationSchema);

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export type PostDoc = InferSchemaType<typeof postSchema> & { _id: Types.ObjectId };

/** Builds the unique indexes before the app accepts requests. */
export async function ensureIndexes(): Promise<void> {
  await Promise.all([User, Follow, Post, Like, Notification].map((m) => m.syncIndexes()));
}

export function publicUser(u: Pick<UserDoc, '_id' | 'username' | 'displayName' | 'bio'> & Partial<UserDoc>) {
  return {
    id: String(u._id),
    username: u.username,
    displayName: u.displayName,
    bio: u.bio ?? '',
    followersCount: u.followersCount ?? 0,
    followingCount: u.followingCount ?? 0,
    postsCount: u.postsCount ?? 0,
  };
}
