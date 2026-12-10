import { errorCode } from '../../auth/data-access/api-fetch.ts'
import { FixTimeoutError, FixUnavailableError } from '../../discover/util/join-failure-message.ts'

const SERVER_MESSAGE = new Set(['bad_radius', 'bad_description', 'forbidden', 'not_verified'])

/** The line a failed create shows: the server's own words for the ones it can explain, else a generic one. */
export function createRoomErrorMessage(error: unknown): string {
  if (error instanceof FixUnavailableError) return 'Location is off. Allow it.'
  if (error instanceof FixTimeoutError) return 'No location fix. Try near a window.'
  const code = errorCode(error)
  if (error instanceof Error && code && SERVER_MESSAGE.has(code)) return error.message
  return "Couldn't create. Try again."
}
