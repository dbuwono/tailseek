import type { TokenDetailResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { ApiError, apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

/** One token at events: its quote, how many hold it at how many events, and those events. Public; cached for 5 minutes like the lists. */
export function useTokenDetail(mint: string) {
  const { token } = useSession()
  return useQuery({
    queryFn: () => apiFetch<TokenDetailResponse>(`/explore/tokens/${encodeURIComponent(mint)}`, { token }),
    queryKey: ['token', mint],
    // One more try when the network failed: a dead pooled connection fails the first, the second goes out fresh.
    retry: (failures, error) => failures < 1 && error instanceof ApiError && error.code === 'network',
    staleTime: 5 * 60_000,
  })
}
