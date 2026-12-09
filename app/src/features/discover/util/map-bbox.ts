export type Bbox = [minLng: number, minLat: number, maxLng: number, maxLat: number]

/** The global grid the view snaps to: 0.1 degrees is about 11 km, so the server learns only which cells, never a close centre. */
const CELL = 0.1

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value))
/** Rounding the quotient first keeps a value already on the grid from jumping a cell on float noise. */
const cell = (value: number, round: (n: number) => number) =>
  Math.round(round(Math.round((value / CELL) * 1e6) / 1e6) * CELL * 100) / 100

/**
 * The map view as the server's bbox: clamped to the world, then snapped outward to the 0.1 degree grid (mins down,
 * maxes up). Panning inside a cell gives the same box, so it reuses the cached query. Null when nothing is left, e.g.
 * a view that wraps the antimeridian: the server rejects those.
 */
export function toBbox([west, south, east, north]: readonly number[]): Bbox | null {
  const box: Bbox = [
    cell(clamp(west, 180), Math.floor),
    cell(clamp(south, 90), Math.floor),
    cell(clamp(east, 180), Math.ceil),
    cell(clamp(north, 90), Math.ceil),
  ]
  return box.every(Number.isFinite) && box[0] < box[2] && box[1] < box[3] ? box : null
}
