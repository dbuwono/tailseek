import type { HoldingsResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

/** The signed-in wallet's own tokens, from `/me/holdings`. One cache entry per address, shared by every caller. */
export function useMyHoldings(options: { refetchInterval?: number | false; staleTime?: number } = {}) {
  const { authFetch, session } = useSession()
  return useQuery({
    ...options,
    enabled: !!session,
    queryFn: () => authFetch<HoldingsResponse>('/me/holdings'),
    queryKey: ['holdings', session?.address],
    retry: false,
  })
}
