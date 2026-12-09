import { useEffect } from 'react'

import type { SocketStatus } from '@/features/rooms/data-access/use-room-socket'

/**
 * Refetches whenever the socket opens, so messages missed while it was closed are caught up. A fetch already running
 * with cached data is restarted, so the answer is read after the socket is registered.
 */
export function useRefetchOnOpen(refetch: () => unknown, status: SocketStatus) {
  useEffect(() => {
    if (status === 'open') void refetch()
  }, [status, refetch])
}
