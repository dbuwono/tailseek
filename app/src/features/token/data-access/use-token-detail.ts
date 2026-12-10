import type { TokenDetailResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

/** One token at events: its quote, how many hold it at how many events, and those events. Public; cached for 5 minutes like the lists. */
export function useTokenDetail(mint: string) {
  return useQuery({
    queryFn: () => apiFetch<TokenDetailResponse>(`/explore/tokens/${encodeURIComponent(mint)}`),
    queryKey: ['token', mint],
    retry: false,
    staleTime: 5 * 60_000,
  })
}
