import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { useSession } from '@/features/auth/data-access/session-provider'
import { useMyCard } from '@/features/card/data-access/use-my-card'
import { refreshToast } from '@/features/card/util/refresh-toast'

const TOAST_MS = 3000
const WATCH_MS = 30_000

/**
 * Reads your wallet again (`POST /me/holdings/refresh`, which answers 202 at once), then refetches your card and token
 * list. The card is `pending` until the new build ends, so it polls as it does at sign-in; `refreshing` stays on
 * until the card is fresh, for 30 s at most. A failure, such as the once-a-minute limit, gives a short `toast` for 3 s.
 */
export function useRefreshWallet() {
  const { authFetch, session } = useSession()
  const client = useQueryClient()
  const card = useMyCard()
  const [toast, setToast] = useState<string | null>(null)
  const [watching, setWatching] = useState(false)
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    if (!watching) return
    const timer = setTimeout(() => setWatching(false), WATCH_MS)
    return () => clearTimeout(timer)
  }, [watching])
  const mutation = useMutation({
    mutationFn: () => authFetch<null>('/me/holdings/refresh', { method: 'POST' }),
    onError: (error) => setToast(refreshToast(error)),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['card', session?.address] }),
        client.invalidateQueries({ queryKey: ['holdings', session?.address] }),
      ]),
    onSuccess: () => setWatching(true),
  })
  const refreshing = mutation.isPending || (watching && card.data?.metricsStatus === 'pending')
  return {
    refresh: () => {
      if (!refreshing) mutation.mutate()
    },
    refreshing,
    toast,
  }
}
