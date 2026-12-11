export type Bbox = [minLng: number, minLat: number, maxLng: number, maxLat: number]

/** Snap to a coarse grid so the server cannot infer the exact map centre. */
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

/** A snapped view shares its cache key while panning within a cell and conceals the exact centre. */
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
