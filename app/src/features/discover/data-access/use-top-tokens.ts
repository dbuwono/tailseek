import type { TopTokensResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

/** The tokens held at the most events. Public, and the server caches it for 5 minutes, so the app does too. */
export function useTopTokens() {
  return useQuery({
    queryFn: () => apiFetch<TopTokensResponse>('/explore/top-tokens'),
    queryKey: ['top-tokens'],
    retry: false,
    staleTime: 5 * 60_000,
  })
}
