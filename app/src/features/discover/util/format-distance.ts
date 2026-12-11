/** Round before choosing units so the label cannot show 1000 m. */
export function formatDistance(m: number): string {
  const r = Math.round(m)
  return r < 1000 ? `${r} m away` : `${(m / 1000).toFixed(1)} km away`
}
