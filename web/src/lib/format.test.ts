import { describe, expect, it } from 'vitest';
import { countChars, timeAgo, tokenize } from './format.ts';

describe('tokenize', () => {
  it('finds mentions, hashtags and links', () => {
    expect(tokenize('Hi @Alice, see https://x.dev #NodeJS!')).toEqual([
      { type: 'text', value: 'Hi ' },
      { type: 'mention', value: 'alice' },
      { type: 'text', value: ', see ' },
      { type: 'link', value: 'https://x.dev' },
      { type: 'text', value: ' ' },
      { type: 'hashtag', value: 'NodeJS' },
      { type: 'text', value: '!' },
    ]);
  });

  it('ignores emails and # inside words', () => {
    expect(tokenize('me@site.com C#x')).toEqual([{ type: 'text', value: 'me@site.com C#x' }]);
  });
});

describe('timeAgo', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  it('formats relative times', () => {
    expect(timeAgo('2026-12-13T11:59:50Z', now)).toBe('now');
    expect(timeAgo('2026-12-13T11:55:00Z', now)).toBe('5m');
    expect(timeAgo('2026-12-13T09:00:00Z', now)).toBe('3h');
    expect(timeAgo('2026-12-11T12:00:00Z', now)).toBe('2d');
  });
});

describe('countChars', () => {
  it('counts emoji as one character, like the server', () => {
    expect(countChars('ok 👍🏽')).toBe(4);
  });
});
