import { describe, expect, it } from 'vitest';
import { parseCursor, parseLimit } from './cursor.js';
import { extractHashtags, extractMentions, visibleLength } from './text.js';

describe('extractMentions', () => {
  it('finds unique lowercased usernames', () => {
    expect(extractMentions('Hey @Alice and @bob_99, cc @alice')).toEqual(['alice', 'bob_99']);
  });

  it('ignores emails and too-short names', () => {
    expect(extractMentions('mail me@example.com or @ab')).toEqual([]);
  });
});

describe('extractHashtags', () => {
  it('finds unique lowercased tags, including non-Latin ones', () => {
    expect(extractHashtags('#NodeJS rocks #nodejs #हिंदी')).toEqual(['nodejs', 'हिंदी']);
  });

  it('ignores # inside words and URLs fragments', () => {
    expect(extractHashtags('C#is not a tag, page#section neither')).toEqual([]);
  });
});

describe('visibleLength', () => {
  it('counts an emoji as one character', () => {
    expect(visibleLength('hi 👋🏽')).toBe(4);
  });
});

describe('pagination helpers', () => {
  it('validates cursors and clamps limits', () => {
    expect(parseCursor(undefined)).toBeUndefined();
    expect(() => parseCursor('nope')).toThrow('Invalid cursor');
    expect(String(parseCursor('64b7f0c2a1b2c3d4e5f60718'))).toBe('64b7f0c2a1b2c3d4e5f60718');
    expect(parseLimit('500')).toBe(50);
    expect(parseLimit('abc')).toBe(20);
  });
});
