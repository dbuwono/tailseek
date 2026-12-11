import type { PayWalletResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

/** The signed-in wallet's SOL and `mint` balances on mainnet, and the SOL price: what the trade sheet works from. */
export function usePayWallet(mint: string) {
  const { session, token } = useSession()
  const account = session?.address
  return useQuery({
    enabled: !!account,
    queryFn: () =>
      apiFetch<PayWalletResponse>(`/pay/wallet?account=${account}&mint=${encodeURIComponent(mint)}`, { token }).then(
        (data) => ({
          lamports: BigInt(data.lamports),
          amount: BigInt(data.amount),
          decimals: data.decimals,
          solUsd: data.solUsd,
        }),
      ),
    queryKey: ['pay-wallet', account, mint],
    retry: false,
    staleTime: 15_000,
  })
}
