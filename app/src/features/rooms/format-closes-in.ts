/** "closes in 2h 5m"; under an hour "closes in 5m"; past the time "closed". */
export function formatClosesIn(closesAt: string, now = Date.now()) {
  const mins = Math.floor((Date.parse(closesAt) - now) / 60_000)
  if (!(mins > 0)) return 'closed'
  return `closes in ${mins >= 60 ? `${Math.floor(mins / 60)}h ` : ''}${mins % 60}m`
}
