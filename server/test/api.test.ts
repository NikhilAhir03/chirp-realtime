import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTokenService } from '../src/auth/auth.js';
import { ensureIndexes } from '../src/models/index.js';
import { createRealtime } from '../src/realtime/hub.js';

/**
 * Full API + Socket.io tests against a real MongoDB.
 * Runs when MONGO_URL is set (CI starts a MongoDB service).
 */
const MONGO_URL = process.env.MONGO_URL;

describe.skipIf(!MONGO_URL)('Chirp API (MongoDB)', () => {
  let http: Server;
  let base: string;
  const sockets: Socket[] = [];
  const tokens = createTokenService('test-secret-test-secret-test-secret', '1h');

  beforeAll(async () => {
    await mongoose.connect(MONGO_URL!, { dbName: `chirp_test_${process.pid}` });
    await ensureIndexes();
    http = createServer();
    const { realtime } = createRealtime(http, tokens, '*');
    http.on('request', createApp({ tokens, realtime, corsOrigin: '*', rateLimit: false }));
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  });

  beforeEach(async () => {
    await mongoose.connection.db!.dropDatabase();
    await ensureIndexes();
  });

  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await mongoose.connection.db?.dropDatabase();
    await mongoose.disconnect();
    http?.close();
  });

  const api = () => request(base);

  async function signUp(username: string) {
    const res = await api()
      .post('/api/auth/register')
      .send({ username, displayName: username.toUpperCase(), password: 'password123' })
      .expect(201);
    return { token: res.body.token as string, id: res.body.user.id as string };
  }

  function socketFor(token: string) {
    const s = connect(base, { auth: { token }, transports: ['websocket'], forceNew: true });
    sockets.push(s);
    return new Promise<Socket>((resolve, reject) => {
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });
  }

  const nextEvent = <T>(s: Socket, event: string) =>
    new Promise<T>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`no ${event} within 3s`)), 3000);
      s.once(event, (data: T) => {
        clearTimeout(t);
        resolve(data);
      });
    });

  describe('auth', () => {
    it('registers, logs in and returns the current user', async () => {
      await signUp('alice');
      const login = await api().post('/api/auth/login').send({ username: 'ALICE', password: 'password123' }).expect(200);
      const me = await api().get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`).expect(200);
      expect(me.body.user).toMatchObject({ username: 'alice', displayName: 'ALICE' });
      expect(me.body.user.passwordHash).toBeUndefined();
    });

    it('rejects taken usernames, bad input and wrong passwords', async () => {
      await signUp('alice');
      await api().post('/api/auth/register').send({ username: 'Alice', displayName: 'A', password: 'password123' }).expect(409);
      const bad = await api().post('/api/auth/register').send({ username: 'a!', displayName: '', password: 'x' }).expect(422);
      expect(bad.body.errors.length).toBeGreaterThan(0);
      await api().post('/api/auth/login').send({ username: 'alice', password: 'nope' }).expect(401);
      await api().get('/api/auth/me').expect(401);
    });
  });

  describe('posts', () => {
    it('creates posts with hashtags and enforces the 280-character limit', async () => {
      const a = await signUp('alice');
      const res = await api()
        .post('/api/posts')
        .set('Authorization', `Bearer ${a.token}`)
        .send({ text: 'Hello #Chirp world' })
        .expect(201);
      expect(res.body.post).toMatchObject({ text: 'Hello #Chirp world', likeCount: 0, author: { username: 'alice' } });

      await api().post('/api/posts').set('Authorization', `Bearer ${a.token}`).send({ text: 'x'.repeat(281) }).expect(422);
      await api().post('/api/posts').set('Authorization', `Bearer ${a.token}`).send({ text: '   ' }).expect(422);
      await api().post('/api/posts').send({ text: 'anonymous' }).expect(401);

      const tagged = await api().get('/api/hashtags/chirp').expect(200);
      expect(tagged.body.data).toHaveLength(1);
    });

    it('likes are idempotent and counted once per user', async () => {
      const a = await signUp('alice');
      const b = await signUp('bob');
      const { body } = await api().post('/api/posts').set('Authorization', `Bearer ${a.token}`).send({ text: 'like me' });
      const id = body.post.id;

      await api().post(`/api/posts/${id}/like`).set('Authorization', `Bearer ${b.token}`).expect(200);
      const again = await api().post(`/api/posts/${id}/like`).set('Authorization', `Bearer ${b.token}`).expect(200);
      expect(again.body.post).toMatchObject({ likeCount: 1, likedByMe: true });

      const unliked = await api().delete(`/api/posts/${id}/like`).set('Authorization', `Bearer ${b.token}`).expect(200);
      expect(unliked.body.post).toMatchObject({ likeCount: 0, likedByMe: false });
      await api().delete(`/api/posts/${id}/like`).set('Authorization', `Bearer ${b.token}`).expect(200);
      expect((await api().get(`/api/posts/${id}`)).body.post.likeCount).toBe(0);
    });

    it('threads replies and keeps reply counts in sync on delete', async () => {
      const a = await signUp('alice');
      const b = await signUp('bob');
      const parent = (await api().post('/api/posts').set('Authorization', `Bearer ${a.token}`).send({ text: 'Question?' }))
        .body.post;
      const reply = (
        await api().post('/api/posts').set('Authorization', `Bearer ${b.token}`).send({ text: 'Answer', replyTo: parent.id })
      ).body.post;

      const replies = await api().get(`/api/posts/${parent.id}/replies`).expect(200);
      expect(replies.body.data.map((p: { id: string }) => p.id)).toEqual([reply.id]);
      expect((await api().get(`/api/posts/${parent.id}`)).body.post.replyCount).toBe(1);

      await api().delete(`/api/posts/${reply.id}`).set('Authorization', `Bearer ${a.token}`).expect(403);
      await api().delete(`/api/posts/${reply.id}`).set('Authorization', `Bearer ${b.token}`).expect(204);
      expect((await api().get(`/api/posts/${parent.id}`)).body.post.replyCount).toBe(0);
      await api().get(`/api/posts/${reply.id}`).expect(404);
      await api().get('/api/posts/not-an-id').expect(404);
    });
  });

  describe('follows and timeline', () => {
    it('shows your posts and followed users’ posts, newest first, with cursor pagination', async () => {
      const a = await signUp('alice');
      const b = await signUp('bob');
      const c = await signUp('carol');
      const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

      await api().post('/api/users/bob/follow').set(auth(a.token)).expect(200);
      await api().post('/api/users/bob/follow').set(auth(a.token)).expect(200); // idempotent
      await api().post('/api/users/alice/follow').set(auth(a.token)).expect(422);

      for (let i = 1; i <= 3; i++) await api().post('/api/posts').set(auth(b.token)).send({ text: `bob ${i}` });
      await api().post('/api/posts').set(auth(c.token)).send({ text: 'carol (not followed)' });
      await api().post('/api/posts').set(auth(a.token)).send({ text: 'alice 1' });

      const first = await api().get('/api/timeline?limit=2').set(auth(a.token)).expect(200);
      expect(first.body.data.map((p: { text: string }) => p.text)).toEqual(['alice 1', 'bob 3']);
      const second = await api().get(`/api/timeline?limit=2&cursor=${first.body.nextCursor}`).set(auth(a.token));
      expect(second.body.data.map((p: { text: string }) => p.text)).toEqual(['bob 2', 'bob 1']);
      expect(second.body.nextCursor).toBeNull();

      const bob = await api().get('/api/users/bob').set(auth(a.token)).expect(200);
      expect(bob.body.user).toMatchObject({ followersCount: 1, postsCount: 3, isFollowing: true });

      await api().delete('/api/users/bob/follow').set(auth(a.token)).expect(200);
      const after = await api().get('/api/timeline').set(auth(a.token));
      expect(after.body.data.map((p: { text: string }) => p.text)).toEqual(['alice 1']);
      expect((await api().get('/api/users/bob')).body.user.followersCount).toBe(0);
    });
  });

  describe('notifications', () => {
    it('notifies on follow, like, reply and mention, but not for your own actions', async () => {
      const a = await signUp('alice');
      const b = await signUp('bob');
      const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

      const post = (await api().post('/api/posts').set(auth(a.token)).send({ text: 'hi' })).body.post;
      await api().post('/api/users/alice/follow').set(auth(b.token));
      await api().post(`/api/posts/${post.id}/like`).set(auth(b.token));
      await api().post('/api/posts').set(auth(b.token)).send({ text: 'reply', replyTo: post.id });
      await api().post('/api/posts').set(auth(b.token)).send({ text: 'hey @alice look' });
      await api().post(`/api/posts/${post.id}/like`).set(auth(a.token)); // own like: no notification

      const res = await api().get('/api/notifications').set(auth(a.token)).expect(200);
      expect(res.body.data.map((n: { type: string }) => n.type).sort()).toEqual(['follow', 'like', 'mention', 'reply']);
      expect(res.body.unread).toBe(4);

      await api().post('/api/notifications/read').set(auth(a.token)).expect(204);
      expect((await api().get('/api/notifications').set(auth(a.token))).body.unread).toBe(0);
    });
  });

  describe('real-time (Socket.io)', () => {
    it('rejects sockets without a valid token', async () => {
      await expect(socketFor('garbage')).rejects.toThrow('unauthorized');
    });

    it('pushes new posts to followers, live like counts to watchers, and notifications', async () => {
      const a = await signUp('alice');
      const b = await signUp('bob');
      const c = await signUp('carol');
      await api().post('/api/users/alice/follow').set('Authorization', `Bearer ${b.token}`);

      const bobSocket = await socketFor(b.token);
      const carolSocket = await socketFor(c.token);
      const aliceSocket = await socketFor(a.token);

      let carolGotPost = false;
      carolSocket.on('post:new', () => (carolGotPost = true));

      const incoming = nextEvent<{ text: string; author: { username: string } }>(bobSocket, 'post:new');
      const created = (
        await api().post('/api/posts').set('Authorization', `Bearer ${a.token}`).send({ text: 'live!' })
      ).body.post;
      expect(await incoming).toMatchObject({ text: 'live!', author: { username: 'alice' } });

      // Bob is looking at the post; Carol likes it; Bob sees the new count, Alice gets notified.
      bobSocket.emit('posts:watch', [created.id]);
      await new Promise((r) => setTimeout(r, 100));
      const stats = nextEvent<{ postId: string; likeCount: number }>(bobSocket, 'post:stats');
      const notification = nextEvent<{ type: string; actor: { username: string } }>(aliceSocket, 'notification:new');
      await api().post(`/api/posts/${created.id}/like`).set('Authorization', `Bearer ${c.token}`);

      expect(await stats).toEqual({ postId: created.id, likeCount: 1, replyCount: 0 });
      expect(await notification).toMatchObject({ type: 'like', actor: { username: 'carol' } });
      expect(carolGotPost).toBe(false); // Carol doesn't follow Alice
    });
  });
});
