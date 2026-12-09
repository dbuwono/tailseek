import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { useEffect } from 'react'

import type { SocketStatus } from '@/features/rooms/data-access/use-room-socket'

/**
 * Edits the cached list in place, or refetches it when there is nothing to edit yet or a fetch is running (its answer
 * would overwrite the edit).
 */
export function editOrInvalidate<T>(client: QueryClient, queryKey: QueryKey, change: (prev: T) => T) {
  const prev = client.getQueryData<T>(queryKey)
  if (prev !== undefined && client.isFetching({ queryKey }) === 0) client.setQueryData<T>(queryKey, change(prev))
  else void client.invalidateQueries({ queryKey })
}

/**
 * Refetches whenever the socket opens, so messages missed while it was closed are caught up. A fetch already running
 * (the first one, on mount) is joined, not restarted.
 */
export function useRefetchOnOpen(refetch: (options: { cancelRefetch: boolean }) => unknown, status: SocketStatus) {
  useEffect(() => {
    if (status === 'open') void refetch({ cancelRefetch: false })
  }, [status, refetch])
}
