export type LatLng = { lat: number; lng: number }

/** A fix less accurate than this is too coarse to place a person in a room. */
export const MAX_ACCURACY_M = 100

const EARTH_RADIUS_M = 6_371_000
const RAD = Math.PI / 180

/** Great-circle distance in metres (haversine). */
export function distanceM(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * RAD
  const dLng = (b.lng - a.lng) * RAD
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

/**
 * The room rule for both the backend join check and the app's presence check, so a person who could join is not
 * removed right after. Indoor GPS is often 20 to 60 m off, so the accuracy widens the radius, by at most
 * MAX_ACCURACY_M.
 */
export function isInside(fix: LatLng, center: LatLng, radiusM: number, accuracyM: number): boolean {
  return distanceM(fix, center) <= radiusM + Math.min(accuracyM, MAX_ACCURACY_M)
}
