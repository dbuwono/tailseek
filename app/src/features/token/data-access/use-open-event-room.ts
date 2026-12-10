import { useRouter } from 'expo-router'

import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { tapSelection } from '@/features/ui/util/haptics'

/** Opens an event's room with a tick: the room itself if you are in it, and its numbers if not, as an Explore row does. */
export function useOpenEventRoom(roomId: string) {
  const router = useRouter()
  const member = useJoinedRoom(roomId).data !== undefined
  return () => {
    tapSelection()
    // ponytail: the room and watch screens live in the Explore stack only, so this lands there from any tab.
    router.push(`/(explore)/${member ? 'room' : 'watch'}/${roomId}`)
  }
}
