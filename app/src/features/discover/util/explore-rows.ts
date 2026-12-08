import type { LatLng, PublicRoom } from '@tailseek/sdk'

import { pickRoom } from './pick-room.ts'

export type ExploreRow = { distanceM: number | null; inside: boolean; room: PublicRoom }

/** Rooms you are inside first, then nearest first with a fix; with no fix, the fullest first. */
export function exploreRows(rooms: PublicRoom[], fix: LatLng | null, accuracyM: number): ExploreRow[] {
  if (!fix) {
    return [...rooms]
      .sort((a, b) => b.memberCount - a.memberCount)
      .map((room) => ({ distanceM: null, inside: false, room }))
  }
  const { inside, ranked } = pickRoom(rooms, fix, accuracyM)
  const ids = new Set(inside.map((r) => r.id))
  const rows = ranked.map(({ distanceM, room }) => ({ distanceM, inside: ids.has(room.id), room }))
  return [...rows.filter((r) => r.inside), ...rows.filter((r) => !r.inside)]
}
