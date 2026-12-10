import type { RemovedReason } from '@tailseek/sdk'

import { removedStep } from './socket-message.ts'

/** True when a position update moved the member from inside the room to outside it, so the exit is reported at once. */
export function walkedOut(wasInside: boolean, nowInside: boolean): boolean {
  return wasInside && !nowInside
}

/**
 * What the app-wide heartbeat answer does: `confirm` while the server still counts you; `rejoin` when it timed you out
 * but you are inside a room you joined in this run (as the room socket does); else `clear`, so the app stops saying
 * "You're in". A room restored from storage is never joined again by itself: joining sends your location.
 */
export function beatStep(
  removed: RemovedReason | null,
  inside: boolean,
  restored: boolean,
): 'clear' | 'confirm' | 'rejoin' {
  if (removed === null) return 'confirm'
  return removedStep({ inside, reason: removed, restored }) === 'rejoin' ? 'rejoin' : 'clear'
}
