import type { JoinError } from '@tailseek/sdk'

const MESSAGES: Record<JoinError, string> = {
  coarse_location: 'Your location is too rough. Step outside or near a window and try again.',
  mocked_location: 'Your phone reports a fake location. Turn off mock locations to join.',
  outside_radius: 'You are outside this room. Walk into its circle to join.',
  room_closed: 'This room has closed.',
}

export function joinErrorMessage(code: JoinError): string {
  return MESSAGES[code]
}
