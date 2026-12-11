/** Reject bidi controls so user-written text cannot display in a misleading order. */
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Cs}]/u
/** Require a visible character so invisible fillers cannot pass as a message. */
const VISIBLE = /[^\p{White_Space}\p{Cf}\u115f\u1160\u2800\u3164\uffa0]/u
/** More than 10 combining marks in a row draw over the lines around them. */
const MARK_RUN = /\p{M}{11}/u

export function safeText(value: unknown, maxChars: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return [...text].length <= maxChars && VISIBLE.test(text) && !FORBIDDEN.test(text) && !MARK_RUN.test(text)
    ? text
    : null
}
