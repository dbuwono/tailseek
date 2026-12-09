import type { JoinResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { readJoined } from '@/features/rooms/data-access/joined-store'
import { seedJoined } from '@/features/rooms/util/joined-room'

/** The room you are in: filled by joining, or after a restart from the stored room until the socket answers. */
export function useJoinedRoom(roomId: string) {
  return useQuery<JoinResponse>({
    enabled: false,
    initialData: () => seedJoined(readJoined(), roomId, Date.now()),
    queryFn: () => Promise.reject(new Error('The room is filled by joining.')),
    queryKey: ['room', roomId],
  })
}
