/** How long a room ran: "45m", "3h 20m", "3h", "2d 4h". `to` null means still open, so it counts up to `now`. */
export function formatDuration(from: string, to: string | null, now = Date.now()): string {
  const ms = (to === null ? now : new Date(to).getTime()) - new Date(from).getTime()
  if (!(ms >= 0)) return '—'
  const mins = Math.floor(ms / 60_000)
  const [d, h, m] = [Math.floor(mins / 1440), Math.floor(mins / 60) % 24, mins % 60]
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`
  return `${m}m`
}
