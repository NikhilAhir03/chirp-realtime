import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { TokenService } from '../auth/auth.js';
import { Follow } from '../models/index.js';

/**
 * Events pushed to clients:
 *   post:new          -> to the author and their followers (timeline updates)
 *   post:stats        -> to everyone watching that post (live like/reply counts)
 *   notification:new  -> to the recipient
 */
export interface Realtime {
  newPost(authorId: string, post: unknown): Promise<void>;
  postStats(postId: string, stats: { likeCount: number; replyCount: number }): void;
  notify(userId: string, notification: unknown): void;
}

export const noopRealtime: Realtime = {
  newPost: async () => {},
  postStats: () => {},
  notify: () => {},
};

const MAX_WATCHED_POSTS = 100;

export function createRealtime(http: HttpServer, tokens: TokenService, corsOrigin: string) {
  const io = new Server(http, { cors: { origin: corsOrigin } });

  // Only signed-in users get a socket.
  io.use((socket, next) => {
    try {
      socket.data.userId = tokens.verify(String(socket.handshake.auth?.token ?? ''));
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);

    // Clients tell us which posts are on screen; we keep their counts live.
    socket.on('posts:watch', (ids: unknown) => {
      if (!Array.isArray(ids)) return;
      for (const room of socket.rooms) if (room.startsWith('post:')) socket.leave(room);
      for (const id of ids.slice(0, MAX_WATCHED_POSTS)) {
        if (typeof id === 'string' && /^[a-f0-9]{24}$/.test(id)) socket.join(`post:${id}`);
      }
    });
  });

  const realtime: Realtime = {
    async newPost(authorId, post) {
      // Fan-out on write to connected followers. For very large accounts you'd
      // switch to fan-out on read (followers pull), as the timeline API already does.
      const followers = await Follow.find({ followee: authorId }, { follower: 1 }).lean();
      const rooms = [`user:${authorId}`, ...followers.map((f) => `user:${f.follower}`)];
      io.to(rooms).emit('post:new', post);
    },
    postStats(postId, stats) {
      io.to(`post:${postId}`).emit('post:stats', { postId, ...stats });
    },
    notify(userId, notification) {
      io.to(`user:${userId}`).emit('notification:new', notification);
    },
  };

  return { io, realtime };
}
