import type { Card } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

const POLL_MS = 10_000
/** Match the server's wallet cache so returning to the card does not ask for the same data again. */
const STALE_MS = 2 * 60_000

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
