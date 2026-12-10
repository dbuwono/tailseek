import type { TokenQuote } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

// ponytail: a local copy of the contract. Swap it for `TokenDetailResponse` from `@tailseek/sdk` when the endpoint lands.
export type TokenDetailResponse = {
  demo?: true
  events: number
  holders: number
  quote: TokenQuote | null
  rooms: { demo?: true; holders: number; id: string; name: string; recordedAt: string }[]
  symbol: string
  token: string
}

/** One token at events: its quote, how many hold it at how many events, and those events. Public; cached for 5 minutes like the lists. */
export function useTokenDetail(mint: string) {
  return useQuery({
    queryFn: () => apiFetch<TokenDetailResponse>(`/explore/tokens/${encodeURIComponent(mint)}`),
    queryKey: ['token', mint],
    retry: false,
    staleTime: 5 * 60_000,
  })
}
