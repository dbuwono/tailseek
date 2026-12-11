const DASH = '—'

/** A signed percent with `digits` decimals ("+2.40%"), or a dash for null. */
export function formatSignedPct(value: number | null, digits: number): string {
  if (value === null) return DASH
  const text = value.toFixed(digits)
  const n = Number(text)
  return `${n > 0 ? '+' : ''}${n === 0 ? (0).toFixed(digits) : text}%`
}

/** Room PnL, written one way everywhere: signed, one decimal, a true minus ("+12.4%", "−3.0%", "0.0%"). */
export const formatRoomPnl = (value: number) => formatSignedPct(value, 1).replace('-', '−')

/** Up, down or flat by the sign a signed percent shows, so a "0.0%" is never coloured. */
export const signedTone = (text: string): 'down' | 'flat' | 'up' =>
  text.startsWith('+') ? 'up' : /^[-−]/.test(text) ? 'down' : 'flat'

/** A number as a rounded whole, or a dash for null. */
export function formatWhole(value: number | null): string {
  return value === null ? DASH : String(Math.round(value))
}

/** Hold days with one decimal below 10, whole above; a dash for null. */
export function formatDays(value: number | null | undefined): string {
  if (value === null || value === undefined) return DASH
  return value < 10 ? value.toFixed(1) : String(Math.round(value))
}

/** A drawdown fraction (0.6) as a whole percent ("60%"), or a dash for null. */
export function formatDrawdown(value: number | null | undefined): string {
  return value === null || value === undefined ? DASH : `${Math.round(value * 100)}%`
}
