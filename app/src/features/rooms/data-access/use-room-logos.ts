import type { RoomQuotesResponse } from '@tailseek/sdk'
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

const STALE_MS = 5 * 60_000
const EMPTY: ReadonlyMap<string, string | null> = new Map()
const toLogos = (r: RoomQuotesResponse) => new Map(r.quotes.map((q) => [q.token, q.imageUrl]))

/** Keep existing logos while refetching so the room does not flash blank on membership changes. */
export function useRoomLogos(roomId: string, mints: readonly string[]): ReadonlyMap<string, string | null> {
  const { authFetch, session } = useSession()
  const { data } = useQuery({
    enabled: !!session && mints.length > 0,
    placeholderData: keepPreviousData,
    queryFn: () => authFetch<RoomQuotesResponse>(`/rooms/${roomId}/quotes`),
    queryKey: ['room-quotes', roomId, [...mints].sort().join(',')],
    retry: false,
    select: toLogos,
    staleTime: STALE_MS,
  })
  return data ?? EMPTY
}
