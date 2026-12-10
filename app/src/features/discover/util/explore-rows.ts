import type { LatLng, PublicRoom } from '@tailseek/sdk'

import { pickRoom } from './pick-room.ts'

export type ExploreRow = { distanceM: number | null; inside: boolean; room: PublicRoom }

/**
 * The Explore list: the map rooms you are inside on top, then the newest-first pages without them. The server never
 * sorts by distance, so the order of the pages stays; distances are only labels, computed here. A paged room the map
 * also loaded shows the map's copy: the map polls, the pages do not, so its head count is the one the pin shows.
 */
export function exploreRows(
  paged: PublicRoom[],
  mapRooms: PublicRoom[],
  fix: LatLng | null,
  accuracyM: number,
): ExploreRow[] {
  const onMap = new Map(mapRooms.map((room) => [room.id, room]))
  const pages = paged.map((room) => onMap.get(room.id) ?? room)
  if (!fix) return pages.map((room) => ({ distanceM: null, inside: false, room }))
  const top = pickRoom(mapRooms, fix, accuracyM).inside
  const topIds = new Set(top.map((room) => room.id))
  const list = [...top, ...pages.filter((room) => !topIds.has(room.id))]
  const { inside, ranked } = pickRoom(list, fix, accuracyM)
  const distances = new Map(ranked.map((r) => [r.room.id, r.distanceM]))
  const insideIds = new Set(inside.map((room) => room.id))
  return list.map((room) => ({ distanceM: distances.get(room.id) ?? null, inside: insideIds.has(room.id), room }))
}

/**
 * The few rooms Explore shows: the ones you are inside, then the nearest. A room with no distance (no fix yet) comes
 * last, and rooms that tie keep the order of the list.
 */
export function nearestRows(rows: ExploreRow[], max: number): ExploreRow[] {
  const rank = (row: ExploreRow) => (row.inside ? -1 : (row.distanceM ?? Infinity))
  return rows
    .map((row, i) => ({ i, row }))
    .sort((a, b) => {
      const d = rank(a.row) - rank(b.row)
      return Number.isNaN(d) || d === 0 ? a.i - b.i : d
    })
    .slice(0, max)
    .map(({ row }) => row)
}
