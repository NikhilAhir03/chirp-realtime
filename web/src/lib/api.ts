export type User = {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  isFollowing?: boolean;
};

export type Post = {
  id: string;
  text: string;
  author: { id: string; username: string; displayName: string };
  replyTo: string | null;
  likeCount: number;
  replyCount: number;
  likedByMe: boolean;
  createdAt: string;
};

export type Notification = {
  id: string;
  type: 'like' | 'reply' | 'follow' | 'mention';
  actor: { id: string; username: string; displayName: string } | null;
  postId: string | null;
  read: boolean;
  createdAt: string;
};

export type Page<T> = { data: T[]; nextCursor: string | null };

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
const TOKEN_KEY = 'chirp.token';
let memoryToken: string | null = null;

export const session = {
  get token(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY) ?? memoryToken;
    } catch {
      return memoryToken;
    }
  },
  set token(value: string | null) {
    memoryToken = value;
    try {
      if (value) localStorage.setItem(TOKEN_KEY, value);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* private mode: keep it in memory */
    }
  },
};

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  if (session.token) headers.set('Authorization', `Bearer ${session.token}`);

  const res = await fetch(`${BASE}/api${path}`, { ...init, headers });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) session.token = null;
    throw new ApiError(res.status, body.message ?? `Request failed (${res.status})`);
  }
  return body as T;
}

const qs = (cursor?: string | null) => (cursor ? `?cursor=${encodeURIComponent(cursor)}` : '');
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });

export const api = {
  register: (username: string, displayName: string, password: string) =>
    call<{ token: string; user: User }>('/auth/register', post({ username, displayName, password })),
  login: (username: string, password: string) =>
    call<{ token: string; user: User }>('/auth/login', post({ username, password })),
  me: () => call<{ user: User }>('/auth/me'),

  timeline: (cursor?: string | null) => call<Page<Post>>(`/timeline${qs(cursor)}`),
  hashtag: (tag: string, cursor?: string | null) => call<Page<Post>>(`/hashtags/${encodeURIComponent(tag)}${qs(cursor)}`),
  createPost: (text: string, replyTo?: string) => call<{ post: Post }>('/posts', post({ text, replyTo })),
  getPost: (id: string) => call<{ post: Post }>(`/posts/${id}`),
  replies: (id: string, cursor?: string | null) => call<Page<Post>>(`/posts/${id}/replies${qs(cursor)}`),
  deletePost: (id: string) => call<void>(`/posts/${id}`, { method: 'DELETE' }),
  like: (id: string) => call<{ post: Post }>(`/posts/${id}/like`, { method: 'POST' }),
  unlike: (id: string) => call<{ post: Post }>(`/posts/${id}/like`, { method: 'DELETE' }),

  user: (username: string) => call<{ user: User }>(`/users/${username}`),
  userPosts: (username: string, cursor?: string | null) => call<Page<Post>>(`/users/${username}/posts${qs(cursor)}`),
  follow: (username: string) => call<{ user: User }>(`/users/${username}/follow`, { method: 'POST' }),
  unfollow: (username: string) => call<{ user: User }>(`/users/${username}/follow`, { method: 'DELETE' }),
  suggestions: () => call<{ data: User[] }>('/users/suggestions'),
  updateProfile: (data: { displayName?: string; bio?: string }) =>
    call<{ user: User }>('/users/me', { method: 'PATCH', body: JSON.stringify(data) }),

  notifications: (cursor?: string | null) =>
    call<Page<Notification> & { unread: number }>(`/notifications${qs(cursor)}`),
  markRead: () => call<void>('/notifications/read', { method: 'POST' }),
};
