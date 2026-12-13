import { useCallback, useEffect, useState } from 'react';
import type { Page, Post } from '../lib/api.ts';
import { useLive, useLivePosts } from '../lib/live.tsx';
import { PostCard } from './PostCard.tsx';

type Props = {
  load: (cursor?: string | null) => Promise<Page<Post>>;
  meId: string;
  /** Show a "new posts" banner for live posts (home timeline). */
  live?: boolean;
  /** Posts created on this page, prepended immediately. */
  prepend?: Post | null;
  empty: string;
};

export function Feed({ load, meId, live, prepend, empty }: Props) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Post[]>([]);
  const { socket } = useLive();

  useLivePosts(posts, setPosts);

  const loadFirst = useCallback(async () => {
    try {
      const page = await load();
      setPosts(page.data);
      setCursor(page.nextCursor);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    void loadFirst();
  }, [loadFirst]);

  useEffect(() => {
    if (prepend) setPosts((prev) => (prev.some((p) => p.id === prepend.id) ? prev : [prepend, ...prev]));
  }, [prepend]);

  // New posts from people you follow wait behind a banner instead of shifting the page.
  useEffect(() => {
    if (!live || !socket) return;
    const onNew = (post: Post) => {
      if (post.author.id === meId) return; // own posts are added directly
      setPending((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
    };
    socket.on('post:new', onNew);
    return () => {
      socket.off('post:new', onNew);
    };
  }, [live, socket, meId]);

  async function more() {
    if (!cursor) return;
    const page = await load(cursor);
    setPosts((prev) => [...prev, ...page.data.filter((p) => !prev.some((q) => q.id === p.id))]);
    setCursor(page.nextCursor);
  }

  function showPending() {
    setPosts((prev) => [...pending.filter((p) => !prev.some((q) => q.id === p.id)), ...prev]);
    setPending([]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const update = (post: Post) => setPosts((prev) => prev.map((p) => (p.id === post.id ? post : p)));
  const remove = (id: string) => setPosts((prev) => prev.filter((p) => p.id !== id));

  if (loading) return <p className="muted pad">Loading…</p>;
  if (error) return <p className="error pad" role="alert">{error}</p>;

  return (
    <div>
      {pending.length > 0 && (
        <button className="banner" onClick={showPending}>
          Show {pending.length} new {pending.length === 1 ? 'post' : 'posts'}
        </button>
      )}
      {posts.length === 0 && <p className="muted pad">{empty}</p>}
      {posts.map((p) => (
        <PostCard key={p.id} post={p} meId={meId} onChange={update} onDelete={remove} />
      ))}
      {cursor && (
        <button className="secondary block" onClick={() => void more()}>
          Load more
        </button>
      )}
    </div>
  );
}
