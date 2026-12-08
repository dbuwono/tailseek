import type { VisibleMember } from '@tailseek/sdk'

const RECONNECT_STEPS_S = [1, 2, 4, 8, 16, 30]
const RING = 0.85
const EDGE = 0.92

export type Place = { x: number; y: number }

/** Delay before reconnect number `attempt` (0 first): 1, 2, 4, 8, 16, 30, 30… seconds. */
export function backoffMs(attempt: number): number {
  return RECONNECT_STEPS_S[Math.min(attempt, RECONNECT_STEPS_S.length - 1)] * 1000
}

/** Even spots on the outer ring, in unit coordinates (-1..1, y down), in address order so they do not jump on updates. */
export function ringPlaces(addresses: string[]): Map<string, Place> {
  const sorted = [...addresses].sort()
  return new Map(
    sorted.map((address, i) => {
      const angle = (i / sorted.length) * 2 * Math.PI - Math.PI / 2
      return [address, { x: Math.cos(angle) * RING, y: Math.sin(angle) * RING }]
    }),
  )
}

/** A pin (metres east and north of the centre) in unit coordinates, y down, kept inside the circle. */
export function pinPlace(dxM: number, dyM: number, radiusM: number): Place {
  const x = dxM / radiusM
  const y = 0 - dyM / radiusM
  const len = Math.hypot(x, y)
  return len > EDGE ? { x: (x / len) * EDGE, y: (y / len) * EDGE } : { x, y }
}

/** Where each visible member sits: a pinned Open member by its pin, everyone else on the ring. */
export function radarPlaces(
  members: VisibleMember[],
  pins: Record<string, { dxM: number; dyM: number }>,
  radiusM: number,
): Map<string, Place> {
  const pinned = (m: VisibleMember) => m.preset === 'open' && m.pinOn === true && pins[m.address] !== undefined
  const ring = ringPlaces(members.filter((m) => !pinned(m)).map((m) => m.address))
  for (const m of members)
    if (pinned(m)) ring.set(m.address, pinPlace(pins[m.address].dxM, pins[m.address].dyM, radiusM))
  return ring
}
