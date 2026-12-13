import { useState } from 'react';
import { api, type Post } from '../lib/api.ts';
import { timeAgo, tokenize } from '../lib/format.ts';
import { Link, navigate } from '../lib/router.tsx';

type Props = {
  post: Post;
  meId: string;
  onChange: (post: Post) => void;
  onDelete?: (id: string) => void;
  large?: boolean;
};

export function PostText({ text }: { text: string }) {
  return (
    <p className="text">
      {tokenize(text).map((t, i) => {
        switch (t.type) {
          case 'mention':
            return <Link key={i} to={`/u/${t.value}`}>@{t.value}</Link>;
          case 'hashtag':
            return <Link key={i} to={`/tag/${encodeURIComponent(t.value.toLowerCase())}`}>#{t.value}</Link>;
          case 'link':
            return <a key={i} href={t.value} target="_blank" rel="noopener noreferrer nofollow">{t.value}</a>;
          default:
            return <span key={i}>{t.value}</span>;
        }
      })}
    </p>
  );
}

export function PostCard({ post, meId, onChange, onDelete, large }: Props) {
  const [busy, setBusy] = useState(false);

  async function toggleLike() {
    if (busy) return;
    setBusy(true);
    // Optimistic update; the server response (or a live stats event) corrects it.
    onChange({ ...post, likedByMe: !post.likedByMe, likeCount: post.likeCount + (post.likedByMe ? -1 : 1) });
    try {
      const res = post.likedByMe ? await api.unlike(post.id) : await api.like(post.id);
      onChange(res.post);
    } catch {
      onChange(post);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm('Delete this post?')) return;
    await api.deletePost(post.id);
    onDelete?.(post.id);
  }

  return (
    <article className={`post ${large ? 'large' : ''}`} onClick={(e) => {
      if (!large && !(e.target as HTMLElement).closest('a,button')) navigate(`/p/${post.id}`);
    }}>
      <div className="avatar" aria-hidden="true">{post.author.displayName.slice(0, 1).toUpperCase()}</div>
      <div className="body">
        <header>
          <Link to={`/u/${post.author.username}`} className="name">{post.author.displayName}</Link>
          <span className="muted">@{post.author.username} · <time dateTime={post.createdAt} title={new Date(post.createdAt).toLocaleString()}>{timeAgo(post.createdAt)}</time></span>
        </header>
        <PostText text={post.text} />
        <footer>
          <Link to={`/p/${post.id}`} className="action" aria-label={`${post.replyCount} replies`}>
            💬 {post.replyCount}
          </Link>
          <button className={`action ${post.likedByMe ? 'liked' : ''}`} onClick={() => void toggleLike()} aria-pressed={post.likedByMe} aria-label={post.likedByMe ? 'Unlike' : 'Like'}>
            {post.likedByMe ? '♥' : '♡'} {post.likeCount}
          </button>
          {post.author.id === meId && onDelete && (
            <button className="action danger" onClick={() => void remove()} aria-label="Delete post">
              Delete
            </button>
          )}
        </footer>
      </div>
    </article>
  );
}
