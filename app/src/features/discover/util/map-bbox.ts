export type Bbox = [minLng: number, minLat: number, maxLng: number, maxLat: number]

/** The global grid the view snaps to: 0.1 degrees is about 11 km, so the server learns only which cells, never a close centre. */
const CELL = 0.1

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value))
/** Rounding the quotient first keeps a value already on the grid from jumping a cell on float noise. */
const cell = (value: number, round: (n: number) => number) =>
  Math.round(round(Math.round((value / CELL) * 1e6) / 1e6) * CELL * 100) / 100

const snapOut = ([west, south, east, north]: readonly number[]): Bbox => [
  cell(clamp(west, 180), Math.floor),
  cell(clamp(south, 90), Math.floor),
  cell(clamp(east, 180), Math.ceil),
  cell(clamp(north, 90), Math.ceil),
]

/**
 * The map view as the server's bbox, on the 0.1 degree grid. The box is the cell that holds the view's centre plus its 8
 * neighbours, so it depends only on that cell and never on where in it the user is. Only a view wider than that block
 * is snapped outward instead. Clamped to the world. Panning inside a cell gives the same box, so it reuses the cached
 * query. Null when nothing is left, e.g. a view that wraps the antimeridian: the server rejects those.
 */
export function toBbox(view: readonly number[]): Bbox | null {
  const [west, south, east, north] = view
  const around = (centre: number, limit: number): [number, number] => {
    const at = Math.floor(Math.round((centre / CELL) * 1e6) / 1e6)
    return [cell(clamp((at - 1) * CELL, limit), Math.round), cell(clamp((at + 2) * CELL, limit), Math.round)]
  }
  const [minLng, maxLng] = around((west + east) / 2, 180)
  const [minLat, maxLat] = around((south + north) / 2, 90)
  const fits = west >= minLng && east <= maxLng && south >= minLat && north <= maxLat
  const box: Bbox = fits ? [minLng, minLat, maxLng, maxLat] : snapOut(view)
  return box.every(Number.isFinite) && box[0] < box[2] && box[1] < box[3] ? box : null
}
