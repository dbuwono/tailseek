import type { TopTokensResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

/**
 * The tokens held at the most events of the last 7 days. Public, and the server caches it for 5 minutes, so the app
 * does too. With `enabled` false it does not ask.
 */
export function useTopTokens(enabled = true) {
  const { token } = useSession()
  return useQuery({
    enabled,
    queryFn: () => apiFetch<TopTokensResponse>('/explore/top-tokens', { token }),
    queryKey: ['top-tokens'],
    retry: false,
    staleTime: 5 * 60_000,
  })
}
