import type { LatLng, PublicRoom } from '@tailseek/sdk'

// The node test runner cannot load the sdk index, so the geo file is imported directly.
import { distanceM, isInside } from '../../../../../packages/sdk/src/geo.ts'

/** Every room the fix is inside, and the room whose centre is closest (null for an empty list). */
export function pickRoom(rooms: PublicRoom[], fix: LatLng, accuracyM: number) {
  let nearest: PublicRoom | null = null
  let best = Infinity
  for (const r of rooms) {
    const d = distanceM(fix, r)
    if (d < best) {
      best = d
      nearest = r
    }
  }
  return { inside: rooms.filter((r) => isInside(fix, r, r.radiusM, accuracyM)), nearest }
}
