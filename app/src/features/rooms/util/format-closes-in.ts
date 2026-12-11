/**
 * Uses one rounded unit to keep the room header on one line.
 */
export function formatClosesIn(closesAt: string, now = Date.now()) {
  const mins = Math.floor((Date.parse(closesAt) - now) / 60_000)
  if (!(mins > 0)) return 'closed'
  if (mins < 60) return `closes in ${mins}m`
  const hours = Math.round(mins / 60)
  return hours < 24 ? `closes in ${hours}h` : `closes in ${Math.round(mins / 1440)}d`
}
