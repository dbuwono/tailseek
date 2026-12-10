import type { Card } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

const POLL_MS = 10_000
/** The server checks your token list every 2 minutes, so a foreground or a revisit refetches only after that. */
const STALE_MS = 2 * 60_000

/** Your own card, from `/me/card`. It polls every 10 s while the wallet is still being read. */
export function useMyCard() {
  const { authFetch, session } = useSession()
  return useQuery({
    enabled: !!session,
    // An older backend sends no `quotes`; default it so the card still renders.
    queryFn: () => authFetch<Card>('/me/card').then((c) => ({ ...c, quotes: c.quotes ?? [] })),
    queryKey: ['card', session?.address],
    refetchInterval: (q) => (q.state.data?.metricsStatus === 'pending' ? POLL_MS : false),
    retry: false,
    staleTime: STALE_MS,
  })
}
