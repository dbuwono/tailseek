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

/** The "+n" pill after the coins: wide enough for its digits, so its size is known before it draws. */
export const morePillWidth = (more: number) => 12 + 6 * String(more).length

const CORNER = 4
const SEAL = 16
const MET_W = 28
const PILL_H = 14
/** The "👋 waved" tag over a face. */
const WAVED_W = 76
const WAVED_H = 20
/** Rotations tried per ring: the first that keeps every gap wins. */
const TURNS = 24

/** What a face wears, for its size on the radar. */
export type FaceLook = {
  coin: number
  coins: number
  met: boolean
  more: number
  size: number
  verified: boolean
  waved: boolean
}
/** A badge's centre and size, from the centre of its face. */
export type Badge = { h: number; kind: 'coin' | 'met' | 'more' | 'seal' | 'waved'; w: number; x: number; y: number }
export type Disc = { r: number; x: number; y: number }
/** A face's place, from the radar's centre, and the angle that points away from you, in radians. */
export type Spot = { angle: number; x: number; y: number }

/**
 * A face's badges. The coins hug the rim on the side away from you, each overlapping the orb by about a third and the
 * one before by a third, with the "+n" pill flush after them; the seal and the Met pill sit past the top-left corner,
 * and the wave tag over the top.
 */
export function faceBadges(look: FaceLook, angle: number): Badge[] {
  const { coin, coins, more, size } = look
  const half = size / 2
  const ring = half + coin / 6
  const step = (coin * 2) / 3 / ring
  const pill = more > 0 && coins > 0 ? morePillWidth(more) : 0
  // The angular span of the row, centred on the outward direction.
  const span = (coins - 1) * step + (pill > 0 ? (coin / 2 + pill / 2) / ring : 0)
  const at = (offset: number, w: number, h: number, kind: Badge['kind']): Badge => ({
    h,
    kind,
    w,
    x: ring * Math.cos(angle - span / 2 + offset),
    y: ring * Math.sin(angle - span / 2 + offset),
  })
  const badges = Array.from({ length: coins }, (_, i) => at(i * step, coin, coin, 'coin'))
  if (pill > 0) badges.push(at((coins - 1) * step + (coin / 2 + pill / 2) / ring, pill, PILL_H, 'more'))
  const corner = -(half + CORNER - SEAL / 2)
  if (look.verified) badges.push({ h: SEAL, kind: 'seal', w: SEAL, x: corner, y: corner })
  if (look.met)
    badges.push({
      h: SEAL,
      kind: 'met',
      w: MET_W,
      x: -(half + CORNER) + (look.verified ? SEAL + 2 : 0) + MET_W / 2,
      y: corner,
    })
  if (look.waved) badges.push({ h: WAVED_H, kind: 'waved', w: WAVED_W, x: 0, y: -(half + 2 + WAVED_H / 2) })
  return badges
}

/** A row of circles covering a box as wide as or wider than it is tall. */
function boxCircles(cx: number, cy: number, w: number, h: number): Disc[] {
  const count = Math.max(1, Math.ceil((w - h) / (h / 2)) + 1)
  const from = cx - w / 2 + h / 2
  const span = w - h
  return Array.from({ length: count }, (_, i) => ({
    r: h / 2,
    x: count === 1 ? cx : from + (span * i) / (count - 1),
    y: cy,
  }))
}

/** Everything a face covers, as circles from the radar's centre: the orb and each badge. */
export function faceCircles(look: FaceLook, spot: Spot): Disc[] {
  return [
    { r: look.size / 2, x: spot.x, y: spot.y },
    ...faceBadges(look, spot.angle).flatMap((b) => boxCircles(spot.x + b.x, spot.y + b.y, b.w, b.h)),
  ]
}

/** A ring's label: a box from just right of 12 o'clock on the ring, as circles. */
export const labelCircles = (r: number, width: number): Disc[] => boxCircles(4 + width / 2, -r, width, 14)

/** The least clear space between two sets of circles. */
function clearance(a: readonly Disc[], b: readonly Disc[]): number {
  let least = Infinity
  for (const p of a) for (const q of b) least = Math.min(least, Math.hypot(p.x - q.x, p.y - q.y) - p.r - q.r)
  return least
}

const spotAt = (angle: number, r: number): Spot => ({ angle, x: r * Math.cos(angle), y: r * Math.sin(angle) })

/**
 * Where each face of one ring goes, in the order given: n faces evenly spaced in the order of their hash, the whole set
 * turned by a hash of who is on it, so an angle never says where someone stands. First around the whole ring, then
 * across the arc the ring's label leaves free. Of the turns tried, the first that keeps `between` clear of every other
 * face, badge, label and whatever is already placed wins; if none does, the one with the most room.
 */
export function placeRing(
  faces: readonly { address: string; look: FaceLook }[],
  ring: { between: number; label: number; r: number },
  placed: readonly Disc[],
): Spot[] {
  const n = faces.length
  if (n === 0) return []
  const { between, label, r } = ring
  const order = faces
    .map((face, index) => ({ hash: tsHash(`${face.address}|radar`), index, look: face.look }))
    .sort((a, b) => a.hash - b.hash || a.index - b.index)
  const shift = tsHash(order.map((o) => o.hash).join('|')) / 2 ** 32
  // The label's span, from 12 o'clock clockwise, widened by an orb; the turns keep the badges off it.
  const pad = Math.max(...order.map((o) => o.look.size / 2)) + between
  const from = Math.asin(Math.max(-1, Math.min(1, (4 - pad) / r)))
  const to = Math.min(Math.asin(Math.min(1, (4 + label + pad) / r)), Math.acos(Math.max(-1, 1 - (7 + pad) / r)))
  const modes = [
    { arc: TAU, start: 0 },
    { arc: TAU - (to - from), start: to },
  ]
  let best: { room: number; spots: Spot[] } | null = null
  search: for (const { arc, start } of modes)
    for (let k = 0; k < TURNS; k++) {
      const step = arc / n
      const at = (i: number) =>
        arc === TAU ? (shift + k / TURNS + i) * step : start + (i + ((shift + k / TURNS) % 1)) * step
      const spots = order.map((_, i) => spotAt(at(i) - Math.PI / 2, r))
      const covers = order.map((o, i) => faceCircles(o.look, spots[i]!))
      let room = Infinity
      covers.forEach((c, i) => {
        room = Math.min(room, clearance(c, placed))
        for (let j = i + 1; j < n; j++) room = Math.min(room, clearance(c, covers[j]!))
      })
      if (!best || room > best.room) best = { room, spots }
      if (room >= between) break search
    }
  const out = new Array<Spot>(n)
  order.forEach((o, i) => {
    const spot = best!.spots[i]!
    out[o.index] = { ...spot, angle: ((spot.angle % TAU) + TAU) % TAU }
  })
  return out
}
