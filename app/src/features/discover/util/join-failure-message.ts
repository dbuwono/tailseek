import type { JoinError } from '@tailseek/sdk'

import { errorCode } from '../../auth/data-access/api-fetch.ts'
import { joinErrorMessage } from './join-error-message.ts'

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

export function joinFailureMessage(error: unknown, copy: (code: JoinError) => string | undefined = joinErrorMessage) {
  if (error instanceof FixUnavailableError) return 'Location is off. Allow it to join.'
  if (error instanceof FixTimeoutError) return 'Location too rough. Try near a window.'
  const code = errorCode(error)
  return (code ? copy(code as JoinError) : undefined) ?? 'Could not join. Try again.'
}
