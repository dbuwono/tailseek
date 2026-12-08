import { FixTimeoutError, FixUnavailableError } from '../../discover/util/join-failure-message.ts'

const SERVER_MESSAGE = new Set(['bad_radius', 'forbidden', 'not_verified'])

/** The line a failed create shows: the server's own words for the three it can explain, else a generic one. */
export function createRoomErrorMessage(error: unknown): string {
  if (error instanceof FixUnavailableError) return 'Location is off. Allow it to create a room.'
  if (error instanceof FixTimeoutError) return 'Could not get your location. Try again near a window.'
  if (error instanceof Error && 'code' in error && typeof error.code === 'string' && SERVER_MESSAGE.has(error.code))
    return error.message
  return 'Could not create the room. Try again.'
}
