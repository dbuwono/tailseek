/**
 * C0 and C1 control characters except the tab, the line feed and the carriage return; the bidi embeddings, overrides
 * and isolates, which can make text show in another order; and a lone surrogate, which a database stores as other text.
 */
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Cs}]/u
/** One character that shows: not a space, not a format character, not a blank filler such as U+2800 or U+3164. */
const VISIBLE = /[^\p{White_Space}\p{Cf}\u115f\u1160\u2800\u3164\uffa0]/u
/** More than 10 combining marks in a row draw over the lines around them. */
const MARK_RUN = /\p{M}{11}/u

/**
 * The one rule for free text a person writes for others (a direct message, a room description): `value` with its ends
 * trimmed, or null when it is not a string, has more than `maxChars` code points, has nothing that shows, or has a
 * character that the rules above refuse.
 */
export function safeText(value: unknown, maxChars: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return [...text].length <= maxChars && VISIBLE.test(text) && !FORBIDDEN.test(text) && !MARK_RUN.test(text)
    ? text
    : null
}
