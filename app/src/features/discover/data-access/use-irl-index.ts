import type { IndexResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

export const IRL_INDEX_KEY = ['irl-index']

/** This week's IRL Index. Public, and the server caches it for 5 minutes, so the app does too. */
export function useIrlIndex() {
  return useQuery({
    queryFn: () => apiFetch<IndexResponse>('/explore/index'),
    queryKey: IRL_INDEX_KEY,
    retry: false,
    staleTime: 5 * 60_000,
  })
}
