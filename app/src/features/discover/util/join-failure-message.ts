import type { JoinError } from '@tailseek/sdk'

import { joinErrorMessage } from './join-error-message.ts'

/** Thrown when no precise fix arrives in time. */
export class FixTimeoutError extends Error {
  constructor() {
    super('timeout')
  }
}

/** Thrown when location permission is off, so a retry cannot work until the user allows it. */
export class FixUnavailableError extends Error {
  constructor() {
    super('location off')
  }
}

/** The text a failed join shows in the preset sheet: the server's join error, a fix timeout, or a generic line. */
export function joinFailureMessage(error: unknown, copy: (code: JoinError) => string | undefined = joinErrorMessage) {
  if (error instanceof FixUnavailableError) return 'Location is off. Allow it to join.'
  if (error instanceof FixTimeoutError) return 'Could not get a precise location. Try again near a window.'
  const code = error instanceof Error && 'code' in error ? error.code : undefined
  return (typeof code === 'string' ? copy(code as JoinError) : undefined) ?? 'Could not join. Try again.'
}
