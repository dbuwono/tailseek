import type { PayQuoteResponse, TradeSide } from '@tailseek/sdk'
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

export function usePayQuote(side: TradeSide, mint: string, amount: bigint | null) {
  const { token } = useSession()
  return useQuery({
    enabled: amount !== null,
    placeholderData: keepPreviousData,
    queryFn: () =>
      apiFetch<PayQuoteResponse>(`/pay/quote?side=${side}&mint=${encodeURIComponent(mint)}&amount=${amount}`, {
        token,
      }),
    queryKey: ['pay-quote', side, mint, String(amount)],
    retry: false,
    // Match the server cache so the sheet does not approve a stale estimate.
    staleTime: 5_000,
    refetchInterval: 15_000,
  })
}
