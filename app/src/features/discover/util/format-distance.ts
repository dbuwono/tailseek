/** "120 m away" under a kilometre, "1.4 km away" above. */
export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m away` : `${(m / 1000).toFixed(1)} km away`
}
