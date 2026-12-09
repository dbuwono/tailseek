const RECONNECT_STEPS_S = [1, 2, 4, 8, 16, 30]
const RING = 0.85

export type Place = { x: number; y: number }

/** The attempt number of the longest delay: a rate-limited socket starts there. */
export const LAST_STEP = RECONNECT_STEPS_S.length - 1

/** Delay before reconnect number `attempt` (0 first): 1, 2, 4, 8, 16, 30, 30… seconds. */
export function backoffMs(attempt: number): number {
  return RECONNECT_STEPS_S[Math.min(attempt, LAST_STEP)] * 1000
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
