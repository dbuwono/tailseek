import type { LatLng } from '@tailseek/sdk'

const EARTH_RADIUS_M = 6_371_000
const RAD = Math.PI / 180

/** A closed ring of steps + 1 points, radiusM from the centre (spherical approximation), as a [lng, lat] GeoJSON Polygon. */
export function circlePolygon(center: LatLng, radiusM: number, steps = 48): GeoJSON.Polygon {
  const lat = center.lat * RAD
  const lng = center.lng * RAD
  const d = radiusM / EARTH_RADIUS_M
  const ring: [number, number][] = []
  for (let i = 0; i < steps; i++) {
    const bearing = (2 * Math.PI * i) / steps
    const pLat = Math.asin(Math.sin(lat) * Math.cos(d) + Math.cos(lat) * Math.sin(d) * Math.cos(bearing))
    const pLng =
      lng + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(lat), Math.cos(d) - Math.sin(lat) * Math.sin(pLat))
    ring.push([pLng / RAD, pLat / RAD])
  }
  ring.push(ring[0])
  return { coordinates: [ring], type: 'Polygon' }
}
