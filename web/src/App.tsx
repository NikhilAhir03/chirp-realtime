import { useEffect, useState, type ReactNode } from 'react';
import { api, session, type User } from './lib/api.ts';
import { LiveProvider, useLive } from './lib/live.tsx';
import { Link, match, navigate, usePath } from './lib/router.tsx';
import { AuthPage, HomePage, NotificationsPage, PostPage, ProfilePage, Suggestions, TagPage } from './pages.tsx';

export default function App() {
  const [me, setMe] = useState<User | null>(null);
  const [checking, setChecking] = useState(() => Boolean(session.token));

  useEffect(() => {
    if (!checking) return;
    api.me().then((r) => setMe(r.user), () => (session.token = null)).finally(() => setChecking(false));
  }, [checking]);

  if (checking) return <p className="muted pad center">Loading…</p>;
  if (!me) return <AuthPage onSignedIn={setMe} />;

  return (
    <LiveProvider>
      <Shell me={me} setMe={setMe} onSignOut={() => { session.token = null; setMe(null); navigate('/'); }} />
    </LiveProvider>
  );
}

function Shell({ me, setMe, onSignOut }: { me: User; setMe: (u: User) => void; onSignOut: () => void }) {
  const path = usePath();
  const { unread, connected, setUnread } = useLive();

  useEffect(() => {
    api.notifications().then((r) => setUnread(r.unread), () => {});
  }, [setUnread]);

  let page;
  let m;
  if ((m = match('/u/:username', path))) page = <ProfilePage key={m.username} me={me} username={m.username} onMeChange={setMe} />;
  else if ((m = match('/p/:id', path))) page = <PostPage key={m.id} me={me} id={m.id} />;
  else if ((m = match('/tag/:tag', path))) page = <TagPage me={me} tag={m.tag} />;
  else if (path === '/notifications') page = <NotificationsPage />;
  else page = <HomePage me={me} />;

  const nav = (to: string, label: string, extra?: ReactNode) => (
    <Link to={to} className={path === to ? 'active' : ''} aria-current={path === to ? 'page' : undefined}>
      {label}
      {extra}
    </Link>
  );

  return (
    <div className="layout">
      <nav className="nav" aria-label="Main">
        <Link to="/" className="logo">Chirp</Link>
        {nav('/', 'Home')}
        {nav('/notifications', 'Notifications', unread > 0 && <span className="badge" aria-label={`${unread} unread`}>{unread}</span>)}
        {nav(`/u/${me.username}`, 'Profile')}
        <button className="link" onClick={onSignOut}>Sign out</button>
        <span className={`status ${connected ? 'on' : ''}`} title={connected ? 'Live updates on' : 'Reconnecting…'}>
          {connected ? '● Live' : '○ Offline'}
        </span>
      </nav>
      <main className="main">{page}</main>
      <aside className="side">
        <Suggestions />
      </aside>
    </div>
  );
}
