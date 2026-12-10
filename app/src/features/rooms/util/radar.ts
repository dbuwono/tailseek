const RECONNECT_STEPS_S = [1, 2, 4, 8, 16, 30]

/** The attempt number of the longest delay: a rate-limited socket starts there. */
export const LAST_STEP = RECONNECT_STEPS_S.length - 1

/** Delay before reconnect number `attempt` (0 first): 1, 2, 4, 8, 16, 30, 30… seconds. */
export function backoffMs(attempt: number): number {
  return RECONNECT_STEPS_S[Math.min(attempt, LAST_STEP)] * 1000
}
