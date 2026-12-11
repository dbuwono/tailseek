import { API_URL } from '@/features/auth/data-access/api-fetch'
import { isRoomId, parseRoomLink } from '@/features/discover/util/parse-room-url'
import { $roomLink } from '@/features/rooms/data-access/found-room'

/** A room link opens the map and waits in `$roomLink`, because before sign-in there are no tabs to route `/r/<id>` to. */
export function redirectSystemPath({ path }: { path: string }) {
  const id = parseRoomLink(path, API_URL)
  if (!id) return path
  if (isRoomId(id)) $roomLink.set(id)
  // From the Explore tab a bare `/` opens Explore's copy of the map.
  return '/(discover)'
}
