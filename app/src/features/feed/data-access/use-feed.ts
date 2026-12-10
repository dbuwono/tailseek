import type { FeedResponse } from '@tailseek/sdk'
import { useInfiniteQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

/** The moves of your network from `/feed`, newest first and 30 at a time. One cache entry per address. */
export function useFeed() {
  const { authFetch, session } = useSession()
  return useInfiniteQuery({
    enabled: !!session,
    getNextPageParam: (last: FeedResponse) => last.nextCursor,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      authFetch<FeedResponse>(`/feed${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`),
    queryKey: ['feed', session?.address],
    retry: false,
  })
}
