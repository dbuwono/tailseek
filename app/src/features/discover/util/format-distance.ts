/** Round before choosing units so the label cannot show 1000 m or 10.0 km. */
export function formatDistance(m: number): string {
  const r = Math.round(m)
  if (r < 1000) return `${r} m away`
  const km = m / 1000
  return km < 9.95 ? `${km.toFixed(1)} km away` : `${Math.round(km).toLocaleString('en-US')} km away`
}
