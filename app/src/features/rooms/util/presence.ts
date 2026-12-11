import type { RemovedReason } from '@tailseek/sdk'

import { removedStep } from './socket-message.ts'

/** True when a position update moved the member from inside the room to outside it, so the exit is reported at once. */
export function walkedOut(wasInside: boolean, nowInside: boolean): boolean {
  return wasInside && !nowInside
}

/**
 * Restored rooms are never rejoined automatically because joining sends your location.
 */
export function beatStep(
  removed: RemovedReason | null,
  inside: boolean,
  restored: boolean,
): 'clear' | 'confirm' | 'rejoin' {
  if (removed === null) return 'confirm'
  return removedStep({ inside, reason: removed, restored }) === 'rejoin' ? 'rejoin' : 'clear'
}
