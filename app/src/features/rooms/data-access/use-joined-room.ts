import { useStore } from '@nanostores/react'
import type { JoinResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'
import { $confirmed, isRestored, readJoined } from '@/features/rooms/data-access/joined-store'
import { seedJoined } from '@/features/rooms/util/joined-room'

/** The room you are in: filled by joining, or after a restart from the stored room until the socket answers. */
export function useJoinedRoom(roomId: string) {
  const address = useSession().session?.address
  return useQuery<JoinResponse>({
    enabled: false,
    initialData: () => seedJoined(readJoined(), address, roomId, Date.now()),
    queryFn: () => Promise.reject(new Error('The room is filled by joining.')),
    queryKey: ['room', roomId],
  })
}

/**
 * A stored room is considered joined only after this run confirms it with a heartbeat.
 */
export function useInRoom(roomId: string) {
  const joined = useJoinedRoom(roomId).data !== undefined
  const confirmed = useStore($confirmed).includes(roomId)
  return joined && (!isRestored(roomId) || confirmed)
}
