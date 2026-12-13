export const MAX_POST_LENGTH = 280;

const MENTION = /(?:^|[^\w@])@([a-z0-9_]{3,20})\b/gi;
const HASHTAG = /(?:^|[^\w#])#([\p{L}\p{M}\p{N}_]{1,50})/gu;

/** Unique, lowercased @usernames mentioned in a post. */
export function extractMentions(text: string): string[] {
  return [...new Set([...text.matchAll(MENTION)].map((m) => m[1].toLowerCase()))];
}

/** Unique, lowercased #hashtags (without the #). */
export function extractHashtags(text: string): string[] {
  return [...new Set([...text.matchAll(HASHTAG)].map((m) => m[1].toLowerCase()))];
}

/** Counts user-perceived characters, so an emoji counts as one. */
export function visibleLength(text: string): number {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length;
}
