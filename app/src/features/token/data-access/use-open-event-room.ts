import { useRouter } from 'expo-router'

import { useTabPath } from '@/features/core/data-access/use-tab-path'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { tapSelection } from '@/features/ui/util/haptics'

/** Opens an event's room with a tick: the room itself if you are in it, and its numbers if not, as an Explore row does. */
export function useOpenEventRoom(roomId: string) {
  const router = useRouter()
  const tabPath = useTabPath()
  const member = useJoinedRoom(roomId).data !== undefined
  return () => {
    tapSelection()
    router.push(tabPath(`/${member ? 'room' : 'watch'}/${roomId}`))
  }
}
