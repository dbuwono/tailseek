/**
 * One unit, so a room header stays on one line: "closes in 40m" under an hour, "closes in 5h" under a day, else
 * "closes in 7d"; past the time "closed". Hours and days round to the nearest.
 */
export function formatClosesIn(closesAt: string, now = Date.now()) {
  const mins = Math.floor((Date.parse(closesAt) - now) / 60_000)
  if (!(mins > 0)) return 'closed'
  if (mins < 60) return `closes in ${mins}m`
  const hours = Math.round(mins / 60)
  return hours < 24 ? `closes in ${hours}h` : `closes in ${Math.round(mins / 1440)}d`
}
