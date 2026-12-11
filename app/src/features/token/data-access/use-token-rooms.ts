import type { TokenRoomsResponse } from '@tailseek/sdk'
import { useInfiniteQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

/**
 * The events of a token after the first 20 that the detail brings: 20 a page, from the detail's `nextCursor` on. It
 * waits until the list is open and there is a cursor.
 */
export function useTokenRooms(mint: string, cursor: string | null, enabled: boolean) {
  const { token } = useSession()
  return useInfiniteQuery({
    enabled: enabled && cursor !== null,
    getNextPageParam: (last: TokenRoomsResponse) => last.nextCursor,
    initialPageParam: cursor,
    queryFn: ({ pageParam }) =>
      apiFetch<TokenRoomsResponse>(
        `/explore/tokens/${encodeURIComponent(mint)}/rooms?cursor=${encodeURIComponent(pageParam ?? '')}`,
        { token },
      ),
    queryKey: ['token', mint, 'rooms', cursor],
    retry: false,
    staleTime: 5 * 60_000,
  })
}
