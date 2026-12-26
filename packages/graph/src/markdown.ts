/** Escape input that could introduce Markdown structure, HTML or automatic links. */
export const escapeMarkdownText = (text: string) =>
  [...text].map((char) => /[A-Za-z0-9 /-]/.test(char) ? char : `&#${char.codePointAt(0)};`).join('');

/** Control and bidirectional characters can hide or reorder the text around them. */
const UNSAFE = /[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu;
const PATH_CHARS = 160;

/**
 * Untrusted text as inline code, where GitHub activates no mention, link or HTML. A
 * backtick would end the span and a pipe would end a table cell, so text with either
 * falls back to escaped prose.
 */
export function codeSpan(text: string): string {
  const visible = text.replace(UNSAFE, (char) => `\\u${char.codePointAt(0)!.toString(16).padStart(4, '0')}`);
  const chars = [...visible];
  const short = chars.length <= PATH_CHARS ? visible : `${chars.slice(0, 60).join('')}…${chars.slice(-99).join('')}`;
  return short.trim() === '' || /[`|]/.test(short) ? `“${escapeMarkdownText(short)}”` : `\`${short}\``;
}

/** A repository path, with its line, linked under a `…/blob/<commit>/` address when there is one. */
export function linkedPath(path: string, line: number | null, linkBase: string | null): string {
  const label = codeSpan(line === null ? path : `${path}:${line}`);
  if (linkBase === null) return label;
  // encodeURIComponent leaves parentheses, which would end a Markdown link early.
  const encoded = path.split('/').map((part) => encodeURIComponent(part).replace(/[()'*!]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/');
  return `[${label}](${linkBase}${encoded}${line === null ? '' : `#L${line}`})`;
}
