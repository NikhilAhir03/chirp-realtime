import type { Types } from 'mongoose';
import { Like, Post, publicUser, User, type PostDoc } from '../models/index.js';

export type PostView = {
  id: string;
  text: string;
  author: { id: string; username: string; displayName: string };
  replyTo: string | null;
  likeCount: number;
  replyCount: number;
  likedByMe: boolean;
  createdAt: string;
};

/** Turns raw posts into API objects: authors attached and "liked by me" flags, in two batched queries. */
export async function presentPosts(posts: PostDoc[], viewerId?: Types.ObjectId): Promise<PostView[]> {
  if (posts.length === 0) return [];

  const authorIds = [...new Set(posts.map((p) => String(p.author)))];
  const [authors, likes] = await Promise.all([
    User.find({ _id: { $in: authorIds } }, { username: 1, displayName: 1 }).lean(),
    viewerId
      ? Like.find({ user: viewerId, post: { $in: posts.map((p) => p._id) } }, { post: 1 }).lean()
      : Promise.resolve([]),
  ]);
  const byId = new Map(authors.map((a) => [String(a._id), a]));
  const liked = new Set(likes.map((l) => String(l.post)));

  return posts.map((p) => {
    const a = byId.get(String(p.author));
    return {
      id: String(p._id),
      text: p.text,
      author: a
        ? { id: String(a._id), username: a.username, displayName: a.displayName }
        : { id: String(p.author), username: 'deleted', displayName: 'Deleted account' },
      replyTo: p.replyTo ? String(p.replyTo) : null,
      likeCount: p.likeCount,
      replyCount: p.replyCount,
      likedByMe: liked.has(String(p._id)),
      createdAt: new Date(p.createdAt as unknown as Date).toISOString(),
    };
  });
}

export async function presentPost(id: Types.ObjectId | string, viewerId?: Types.ObjectId) {
  const post = await Post.findById(id).lean<PostDoc>();
  return post ? (await presentPosts([post], viewerId))[0] : null;
}

export { publicUser };
