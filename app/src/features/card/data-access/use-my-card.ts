import type { Card } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

const POLL_MS = 10_000

/** Your own card, from `/me/card`. It polls every 10 s while the wallet is still being read. */
export function useMyCard() {
  const { authFetch, session } = useSession()
  return useQuery({
    enabled: !!session,
    queryFn: () => authFetch<Card>('/me/card'),
    queryKey: ['card', session?.address],
    refetchInterval: (q) => (q.state.data?.metricsStatus === 'pending' ? POLL_MS : false),
    retry: false,
  })
}
