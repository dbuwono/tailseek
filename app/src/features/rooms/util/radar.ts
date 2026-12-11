const RECONNECT_STEPS_S = [1, 2, 4, 8, 16, 30]

export const LAST_STEP = RECONNECT_STEPS_S.length - 1

export function backoffMs(attempt: number): number {
  return RECONNECT_STEPS_S[Math.min(attempt, LAST_STEP)] * 1000
}
