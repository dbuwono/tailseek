import type { RecapResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

/** The recap of a room you joined, from `/rooms/:id/recap`. One cache entry per viewer and room. */
export function useRecap(roomId: string) {
  const { authFetch, session } = useSession()
  return useQuery({
    enabled: !!session && !!roomId,
    queryFn: () => authFetch<RecapResponse>(`/rooms/${encodeURIComponent(roomId)}/recap`),
    queryKey: ['recap', session?.address, roomId],
    retry: false,
  })
}
