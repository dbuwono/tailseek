import { useRouter } from 'expo-router'

import { useTabPath } from '@/features/core/data-access/use-tab-path'
import { useInRoom } from '@/features/rooms/data-access/use-joined-room'
import { tapSelection } from '@/features/ui/util/haptics'

export function useOpenEventRoom(roomId: string) {
  const router = useRouter()
  const tabPath = useTabPath()
  const member = useInRoom(roomId)
  return () => {
    tapSelection()
    router.push(tabPath(`/${member ? 'room' : 'watch'}/${roomId}`))
  }
}
