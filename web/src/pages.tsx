import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Composer } from './components/Composer.tsx';
import { Feed } from './components/Feed.tsx';
import { PostCard } from './components/PostCard.tsx';
import { api, session, type Notification, type Post, type User } from './lib/api.ts';
import { timeAgo } from './lib/format.ts';
import { useLive, useLivePosts } from './lib/live.tsx';
import { Link } from './lib/router.tsx';

export function AuthPage({ onSignedIn }: { onSignedIn: (u: User) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res =
        mode === 'login' ? await api.login(username, password) : await api.register(username, displayName, password);
      session.token = res.token;
      onSignedIn(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <h1>Chirp</h1>
      <p className="muted">Short posts, live conversations.</p>
      <form className="card" onSubmit={submit}>
        <h2>{mode === 'login' ? 'Sign in' : 'Create your account'}</h2>
        <label>
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        {mode === 'register' && (
          <label>
            Display name
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" required />
          </label>
        )}
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'register' ? 8 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Sign up'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
          {mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}
        </button>
      </form>
    </main>
  );
}

export function HomePage({ me }: { me: User }) {
  const [created, setCreated] = useState<Post | null>(null);
  const load = useCallback((cursor?: string | null) => api.timeline(cursor), []);
  return (
    <>
      <h1 className="page-title">Home</h1>
      <Composer onPosted={setCreated} />
      <Feed load={load} meId={me.id} live prepend={created} empty="Your timeline is empty. Post something or follow people from the sidebar." />
    </>
  );
}

export function TagPage({ me, tag }: { me: User; tag: string }) {
  const load = useCallback((cursor?: string | null) => api.hashtag(tag, cursor), [tag]);
  return (
    <>
      <h1 className="page-title">#{tag}</h1>
      <Feed key={tag} load={load} meId={me.id} empty={`No posts with #${tag} yet.`} />
    </>
  );
}

export function ProfilePage({ me, username, onMeChange }: { me: User; username: string; onMeChange: (u: User) => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState('');
  const load = useCallback((cursor?: string | null) => api.userPosts(username, cursor), [username]);

  useEffect(() => {
    setUser(null);
    setError(null);
    api.user(username).then((r) => setUser(r.user), (err) => setError(err.message));
  }, [username]);

  async function toggleFollow() {
    if (!user) return;
    const res = user.isFollowing ? await api.unfollow(user.username) : await api.follow(user.username);
    setUser(res.user);
  }

  async function saveBio(e: FormEvent) {
    e.preventDefault();
    const res = await api.updateProfile({ bio });
    setUser((u) => (u ? { ...u, ...res.user } : u));
    onMeChange(res.user);
    setEditing(false);
  }

  if (error) return <p className="error pad">{error}</p>;
  if (!user) return <p className="muted pad">Loading…</p>;
  const isMe = user.id === me.id;

  return (
    <>
      <section className="profile">
        <div className="avatar big" aria-hidden="true">{user.displayName.slice(0, 1).toUpperCase()}</div>
        <div className="grow">
          <h1>{user.displayName}</h1>
          <p className="muted">@{user.username}</p>
          {editing ? (
            <form onSubmit={saveBio} className="row">
              <input value={bio} onChange={(e) => setBio(e.target.value)} maxLength={160} placeholder="A short bio" aria-label="Bio" />
              <button type="submit">Save</button>
            </form>
          ) : (
            <p>{user.bio || (isMe ? <span className="muted">No bio yet.</span> : null)}</p>
          )}
          <p className="stats">
            <strong>{user.postsCount}</strong> posts · <strong>{user.followingCount}</strong> following · <strong>{user.followersCount}</strong> followers
          </p>
        </div>
        {isMe ? (
          !editing && <button className="secondary" onClick={() => { setBio(user.bio); setEditing(true); }}>Edit bio</button>
        ) : (
          <button className={user.isFollowing ? 'secondary' : ''} onClick={() => void toggleFollow()}>
            {user.isFollowing ? 'Following' : 'Follow'}
          </button>
        )}
      </section>
      <Feed key={username} load={load} meId={me.id} empty="No posts yet." />
    </>
  );
}

export function PostPage({ me, id }: { me: User; id: string }) {
  const [post, setPost] = useState<Post[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState<Post | null>(null);
  const loadReplies = useCallback((cursor?: string | null) => api.replies(id, cursor), [id]);
  useLivePosts(post, setPost);

  useEffect(() => {
    setPost([]);
    api.getPost(id).then((r) => setPost([r.post]), (err) => setError(err.message));
  }, [id]);

  if (error) return <p className="error pad">{error}</p>;
  const main = post[0];
  if (!main) return <p className="muted pad">Loading…</p>;

  return (
    <>
      {main.replyTo && <Link to={`/p/${main.replyTo}`} className="muted pad block-link">↑ Show the post this replies to</Link>}
      <PostCard post={main} meId={me.id} large onChange={(p) => setPost([p])} />
      <Composer replyTo={main.id} placeholder={`Reply to @${main.author.username}`} onPosted={(p) => { setReply(p); setPost([{ ...main, replyCount: main.replyCount + 1 }]); }} />
      <h2 className="section-title">Replies</h2>
      <ReplyFeed load={loadReplies} me={me} added={reply} />
    </>
  );
}

function ReplyFeed({ load, me, added }: { load: (c?: string | null) => ReturnType<typeof api.replies>; me: User; added: Post | null }) {
  const [replies, setReplies] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  useLivePosts(replies, setReplies);

  useEffect(() => {
    load().then((p) => { setReplies(p.data); setCursor(p.nextCursor); });
  }, [load]);
  useEffect(() => {
    if (added) setReplies((prev) => (prev.some((p) => p.id === added.id) ? prev : [...prev, added]));
  }, [added]);

  return (
    <div>
      {replies.length === 0 && <p className="muted pad">No replies yet.</p>}
      {replies.map((r) => (
        <PostCard key={r.id} post={r} meId={me.id} onChange={(p) => setReplies((prev) => prev.map((x) => (x.id === p.id ? p : x)))} onDelete={(rid) => setReplies((prev) => prev.filter((x) => x.id !== rid))} />
      ))}
      {cursor && (
        <button className="secondary block" onClick={() => load(cursor).then((p) => { setReplies((prev) => [...prev, ...p.data]); setCursor(p.nextCursor); })}>
          More replies
        </button>
      )}
    </div>
  );
}

const VERB: Record<Notification['type'], string> = {
  like: 'liked your post',
  reply: 'replied to your post',
  follow: 'followed you',
  mention: 'mentioned you',
};

export function NotificationsPage() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const { socket, setUnread } = useLive();

  useEffect(() => {
    api.notifications().then((r) => {
      setItems(r.data);
      setLoading(false);
      if (r.unread) api.markRead().then(() => setUnread(0));
      else setUnread(0);
    });
  }, [setUnread]);

  useEffect(() => {
    if (!socket) return;
    const onNew = (n: Notification) => {
      setItems((prev) => [n, ...prev]);
      void api.markRead().then(() => setUnread(0));
    };
    socket.on('notification:new', onNew);
    return () => {
      socket.off('notification:new', onNew);
    };
  }, [socket, setUnread]);

  if (loading) return <p className="muted pad">Loading…</p>;
  return (
    <>
      <h1 className="page-title">Notifications</h1>
      {items.length === 0 && <p className="muted pad">Nothing yet. Likes, replies, mentions and new followers show up here.</p>}
      <ul className="notifications">
        {items.map((n) => (
          <li key={n.id} className={n.read ? '' : 'unread'}>
            {n.actor ? <Link to={`/u/${n.actor.username}`}><strong>{n.actor.displayName}</strong></Link> : 'Someone'}{' '}
            {n.postId ? <Link to={`/p/${n.postId}`}>{VERB[n.type]}</Link> : VERB[n.type]}
            <span className="muted"> · {timeAgo(String(n.createdAt))}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Suggestions() {
  const [users, setUsers] = useState<User[]>([]);
  useEffect(() => {
    api.suggestions().then((r) => setUsers(r.data), () => {});
  }, []);

  async function follow(u: User) {
    await api.follow(u.username);
    setUsers((prev) => prev.filter((x) => x.id !== u.id));
  }

  if (users.length === 0) return null;
  return (
    <section className="card">
      <h2>Who to follow</h2>
      <ul className="suggestions">
        {users.map((u) => (
          <li key={u.id}>
            <Link to={`/u/${u.username}`}>
              <strong>{u.displayName}</strong> <span className="muted">@{u.username}</span>
            </Link>
            <button className="small" onClick={() => void follow(u)}>Follow</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
