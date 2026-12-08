export type Bbox = [minLng: number, minLat: number, maxLng: number, maxLat: number]

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value))
const round3 = (value: number) => Math.round(value * 1000) / 1000

/**
 * The map view as the server's bbox: clamped to the world, rounded to 3 decimals (about 100 m) so a small pan reuses
 * the cached query. Null when nothing is left, e.g. a view that wraps the antimeridian: the server rejects those.
 */
export function toBbox([west, south, east, north]: readonly number[]): Bbox | null {
  const box: Bbox = [
    round3(clamp(west, 180)),
    round3(clamp(south, 90)),
    round3(clamp(east, 180)),
    round3(clamp(north, 90)),
  ]
  return box.every(Number.isFinite) && box[0] < box[2] && box[1] < box[3] ? box : null
}
