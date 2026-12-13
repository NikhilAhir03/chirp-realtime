import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { session, type Notification, type Post } from './api.ts';

type Stats = { postId: string; likeCount: number; replyCount: number };

type Live = {
  socket: Socket | null;
  connected: boolean;
  unread: number;
  setUnread: (n: number | ((n: number) => number)) => void;
};

const LiveContext = createContext<Live>({ socket: null, connected: false, unread: 0, setUnread: () => {} });

/** One Socket.io connection for the signed-in user, shared by every page. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const s = io((import.meta.env.VITE_API_URL as string | undefined) || undefined, {
      auth: { token: session.token },
      transports: ['websocket'],
    });
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('notification:new', (_n: Notification) => setUnread((u) => u + 1));
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, []);

  return <LiveContext.Provider value={{ socket, connected, unread, setUnread }}>{children}</LiveContext.Provider>;
}

export const useLive = () => useContext(LiveContext);

/**
 * Keeps like/reply counts of the posts on screen live: tells the server which
 * posts are visible and applies incoming stats to them.
 */
export function useLivePosts(posts: Post[], setPosts: (fn: (prev: Post[]) => Post[]) => void) {
  const { socket } = useLive();
  const ids = posts.map((p) => p.id).join(',');

  useEffect(() => {
    if (!socket) return;
    const emit = () => socket.emit('posts:watch', ids ? ids.split(',') : []);
    emit();
    socket.on('connect', emit); // re-subscribe after reconnects
    return () => {
      socket.off('connect', emit);
    };
  }, [socket, ids]);

  const setRef = useRef(setPosts);
  setRef.current = setPosts;
  useEffect(() => {
    if (!socket) return;
    const onStats = (s: Stats) =>
      setRef.current((prev) =>
        prev.map((p) => (p.id === s.postId ? { ...p, likeCount: s.likeCount, replyCount: s.replyCount } : p)),
      );
    socket.on('post:stats', onStats);
    return () => {
      socket.off('post:stats', onStats);
    };
  }, [socket]);
}
