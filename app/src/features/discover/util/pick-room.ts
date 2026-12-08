import type { LatLng, PublicRoom } from '@tailseek/sdk'

// The node test runner cannot load the sdk index, so the geo file is imported directly.
import { distanceM, isInside } from '../../../../../packages/sdk/src/geo.ts'

/** Every room the fix is inside, the room whose centre is closest (null for an empty list), and all rooms by distance. */
export function pickRoom(rooms: PublicRoom[], fix: LatLng, accuracyM: number) {
  const ranked = rooms
    .map((room) => ({ distanceM: distanceM(fix, room), room }))
    .sort((a, b) => a.distanceM - b.distanceM)
  return {
    inside: rooms.filter((r) => isInside(fix, r, r.radiusM, accuracyM)),
    nearest: ranked[0]?.room ?? null,
    ranked,
  }
}
