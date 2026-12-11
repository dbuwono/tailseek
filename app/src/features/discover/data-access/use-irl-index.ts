import type { IndexResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

export const IRL_INDEX_KEY = ['irl-index']

/** This week's IRL Index. Public, and the server caches it for 5 minutes, so the app does too. */
export function useIrlIndex() {
  const { token } = useSession()
  return useQuery({
    queryFn: () => apiFetch<IndexResponse>('/explore/index', { token }),
    queryKey: IRL_INDEX_KEY,
    retry: false,
    staleTime: 5 * 60_000,
  })
}
