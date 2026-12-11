import { API_URL } from '@/features/auth/data-access/api-fetch'
import { isRoomId, parseRoomLink } from '@/features/discover/util/parse-room-url'
import { $roomLink } from '@/features/rooms/data-access/found-room'

/** Room links wait for sign-in because the tab routes are unavailable until then. */
export function redirectSystemPath({ path }: { path: string }) {
  const id = parseRoomLink(path, API_URL)
  if (!id) return path
  if (isRoomId(id)) $roomLink.set(id)
  return '/(discover)'
}
