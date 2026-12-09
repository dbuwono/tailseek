import type { JoinError } from '@tailseek/sdk'

const MESSAGES: Record<JoinError, string> = {
  coarse_location: 'Location too rough. Try near a window.',
  mocked_location: 'Mock location is on. Turn it off.',
  outside_radius: "You're outside this room.",
  room_closed: 'Room closed.',
}

export function joinErrorMessage(code: JoinError): string {
  return MESSAGES[code]
}
