import type { TopTokensResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

/** Match the server's cache to avoid fetching unchanged rankings. */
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
