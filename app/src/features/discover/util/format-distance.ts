/** "120 m away" under a kilometre, "1.4 km away" above. Rounds first so 999.6 m reads as 1.0 km, not 1000 m. */
export function formatDistance(m: number): string {
  const r = Math.round(m)
  return r < 1000 ? `${r} m away` : `${(m / 1000).toFixed(1)} km away`
}
