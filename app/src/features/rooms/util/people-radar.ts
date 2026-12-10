import { tsHash } from '../../ui/util/ts-hash.ts'

const TAU = Math.PI * 2

/** From this many tokens in common a person is a best match. */
export const RADAR_BEST_FROM = 3
/** The faces the inner ring holds at 44 dp without crowding. */
export const RADAR_BEST_MAX = 5
/** The faces of the two inner rings together. */
export const RADAR_FACES_MAX = 12
/** The dots of the outer ring. */
export const RADAR_DOTS_MAX = 24
/** Up to this many people with nothing in common, the outer ring shows them as small faces, not dots: a small room is people, not a crowd. */
export const RADAR_ROOM_FACES_MAX = 10

export type RadarPerson = {
  address: string
  /** How many tokens you both hold. */
  common: number
  /** They waved at you and you have not answered. */
  waved: boolean
}
export type RadarRing = 'best' | 'room' | 'some'

/** The ring a person belongs on: a wave or 3 tokens in common is a best match, 1 or 2 is some in common. */
export function radarRing(p: RadarPerson): RadarRing {
  if (p.waved || p.common >= RADAR_BEST_FROM) return 'best'
  return p.common > 0 ? 'some' : 'room'
}

/**
 * Who the radar draws, however full the room is: up to 5 faces on the best ring, faces on the some ring up to 12 in
 * all, up to 24 dots, and `more` for everyone left over. The strongest go first: a wave, then the most tokens in
 * common, then the hash of the address, so the pick never depends on the order people arrive in. Best matches past the
 * 5 keep a face on the some ring. A small room's outer ring is faces (`room`) instead of dots.
 */
export function radarPick<T extends RadarPerson>(
  people: readonly T[],
): { best: T[]; dots: T[]; more: number; room: T[]; some: T[] } {
  const ranked = people
    .map((person) => ({ hash: tsHash(person.address), person }))
    .sort(
      (a, b) =>
        Number(b.person.waved) - Number(a.person.waved) ||
        b.person.common - a.person.common ||
        a.hash - b.hash ||
        (a.person.address < b.person.address ? -1 : 1),
    )
    .map((r) => r.person)
  const best = ranked.filter((p) => radarRing(p) === 'best').slice(0, RADAR_BEST_MAX)
  const rest = ranked.filter((p) => !best.includes(p))
  const faces = rest.filter((p) => radarRing(p) !== 'room').slice(0, RADAR_FACES_MAX - best.length)
  const outer = rest.filter((p) => !faces.includes(p))
  const room = outer.length <= RADAR_ROOM_FACES_MAX ? outer : []
  const dots = room.length > 0 ? [] : outer.slice(0, RADAR_DOTS_MAX)
  return { best, dots, more: people.length - best.length - faces.length - room.length - dots.length, room, some: faces }
}

/** Where an address sits on its ring, in radians: a hash, so it is always the same and says nothing about where they stand. */
export function radarAngle(address: string): number {
  return ((tsHash(`${address}|radar`) % 360) * Math.PI) / 180
}

/**
 * The angle of each address on one ring, in the order given: the hashed angle, moved as little as needed so that no two
 * are closer than `minGap` radians. The ring is cut at its widest gap, people are pushed forward off the one before,
 * and then back off the one after. With more people than fit, they share the ring equally.
 */
export function spreadAngles(addresses: readonly string[], minGap: number): number[] {
  const n = addresses.length
  if (n === 0) return []
  const gap = Math.min(minGap, TAU / n)
  const sorted = addresses
    .map((address, index) => ({ address, angle: radarAngle(address), index }))
    .sort((a, b) => a.angle - b.angle || (a.address < b.address ? -1 : 1))
  let start = 0
  let widest = -1
  sorted.forEach((s, k) => {
    const before = (s.angle - sorted[(k + n - 1) % n]!.angle + TAU) % TAU
    if (before > widest) [widest, start] = [before, k]
  })
  const line = sorted.map((_, k) => sorted[(start + k) % n]!)
  const origin = line[0]!.angle
  const at = line.map((s) => (s.angle - origin + TAU) % TAU)
  for (let k = 1; k < n; k++) at[k] = Math.max(at[k]!, at[k - 1]! + gap)
  if (n > 1) at[n - 1] = Math.min(at[n - 1]!, TAU - gap)
  for (let k = n - 2; k >= 0; k--) at[k] = Math.min(at[k]!, at[k + 1]! - gap)
  const out = new Array<number>(n)
  line.forEach((s, k) => (out[s.index] = (at[k]! + origin + TAU) % TAU))
  return out
}
