import type { TrendingResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

/** The trending Solana tokens. Public, and the server caches it for 5 minutes, so the app does too. */
export function useTrending() {
  return useQuery({
    queryFn: () => apiFetch<TrendingResponse>('/explore/trending'),
    queryKey: ['trending'],
    retry: false,
    staleTime: 5 * 60_000,
  })
}
