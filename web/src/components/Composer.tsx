import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { api, type Post } from '../lib/api.ts';
import { countChars } from '../lib/format.ts';

const MAX = 280;

type Props = { replyTo?: string; placeholder?: string; onPosted: (post: Post) => void };

export function Composer({ replyTo, placeholder = "What's happening?", onPosted }: Props) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = MAX - countChars(text);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!text.trim() || left < 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.createPost(text.trim(), replyTo);
      setText('');
      onPosted(res.post);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
  }

  return (
    <form className="composer" onSubmit={submit}>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        rows={replyTo ? 2 : 3}
        aria-label={placeholder}
      />
      <div className="row">
        {error && <span className="error" role="alert">{error}</span>}
        <span className={`count ${left < 0 ? 'over' : left < 20 ? 'near' : ''}`} aria-live="polite">{left}</span>
        <button type="submit" disabled={busy || !text.trim() || left < 0}>
          {replyTo ? 'Reply' : 'Post'}
        </button>
      </div>
    </form>
  );
}
