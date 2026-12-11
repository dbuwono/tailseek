import type { ChartRange, TokenChartResponse, TokenMarketResponse } from '@tailseek/sdk'
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

const path = (mint: string) => `/explore/tokens/${encodeURIComponent(mint)}`

/** The server caches this 5 minutes, so the app does too. */
export function useTokenMarket(mint: string) {
  return useQuery({
    queryFn: () => apiFetch<TokenMarketResponse>(`${path(mint)}/market`),
    queryKey: ['token', mint, 'market'],
    retry: false,
    staleTime: 5 * 60_000,
  })
}

/** The last range stays drawn while the next one loads, so the chart never blanks. */
export function useTokenChart(mint: string, range: ChartRange) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => apiFetch<TokenChartResponse>(`${path(mint)}/chart?range=${range}`),
    queryKey: ['token', mint, 'chart', range],
    retry: false,
    staleTime: 5 * 60_000,
  })
}
