import { useEffect } from 'react'

import type { SocketStatus } from '@/features/rooms/data-access/use-room-socket'

/** Restart stale reads on socket open so messages sent during a disconnect are recovered. */
export function useRefetchOnOpen(refetch: () => unknown, status: SocketStatus) {
  useEffect(() => {
    if (status === 'open') void refetch()
  }, [status, refetch])
}
