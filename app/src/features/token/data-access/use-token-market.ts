import type { ChartRange, TokenChartResponse, TokenMarketResponse } from '@tailseek/sdk'
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

const path = (mint: string) => `/explore/tokens/${encodeURIComponent(mint)}`

/** The server caches this 5 minutes, so the app does too. */
export function useTokenMarket(mint: string) {
  const { token } = useSession()
  return useQuery({
    queryFn: () => apiFetch<TokenMarketResponse>(`${path(mint)}/market`, { token }),
    queryKey: ['token', mint, 'market'],
    retry: false,
    staleTime: 5 * 60_000,
  })
}

/** The last range stays drawn while the next one loads, so the chart never blanks. */
export function useTokenChart(mint: string, range: ChartRange) {
  const { token } = useSession()
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => apiFetch<TokenChartResponse>(`${path(mint)}/chart?range=${range}`, { token }),
    queryKey: ['token', mint, 'chart', range],
    retry: false,
    staleTime: 5 * 60_000,
  })
}
