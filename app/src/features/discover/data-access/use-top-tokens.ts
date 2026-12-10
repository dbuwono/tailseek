import type { TopTokensResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

/**
 * The tokens held at the most events of the last 7 days. Public, and the server caches it for 5 minutes, so the app
 * does too. With `enabled` false it does not ask.
 */
export function useTopTokens(enabled = true) {
  return useQuery({
    enabled,
    queryFn: () => apiFetch<TopTokensResponse>('/explore/top-tokens'),
    queryKey: ['top-tokens'],
    retry: false,
    staleTime: 5 * 60_000,
  })
}
