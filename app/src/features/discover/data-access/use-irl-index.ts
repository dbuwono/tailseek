import type { IndexResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

export const IRL_INDEX_KEY = ['irl-index']

/** Match the server's cache to avoid fetching an unchanged index. */
export function useIrlIndex() {
  const { token } = useSession()
  return useQuery({
    queryFn: () => apiFetch<IndexResponse>('/explore/index', { token }),
    queryKey: IRL_INDEX_KEY,
    retry: false,
    staleTime: 5 * 60_000,
  })
}
