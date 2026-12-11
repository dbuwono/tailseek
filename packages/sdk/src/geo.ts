export type LatLng = { lat: number; lng: number }

/** Reject coarse fixes because they cannot reliably place someone within the room boundary. */
export const MAX_ACCURACY_M = 100

const EARTH_RADIUS_M = 6_371_000
const RAD = Math.PI / 180

export function distanceM(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * RAD
  const dLng = (b.lng - a.lng) * RAD
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

/** Use the same tolerance for joining and presence so GPS drift cannot immediately remove a new member. */
export function isInside(fix: LatLng, center: LatLng, radiusM: number, accuracyM: number): boolean {
  return distanceM(fix, center) <= radiusM + Math.min(accuracyM, MAX_ACCURACY_M)
}
