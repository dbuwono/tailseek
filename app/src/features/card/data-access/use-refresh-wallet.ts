import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { useSession } from '@/features/auth/data-access/session-provider'
import { refreshToast } from '@/features/card/util/refresh-toast'

const TOAST_MS = 3000

/**
 * Reads your wallet again (`POST /me/holdings/refresh`), then refetches your card and token list. `refreshing` stays
 * on until both have answered. A failure, such as the once-a-minute limit, gives a short `toast` for 3 s.
 */
export function useRefreshWallet() {
  const { authFetch, session } = useSession()
  const client = useQueryClient()
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])
  const mutation = useMutation({
    mutationFn: () => authFetch<null>('/me/holdings/refresh', { method: 'POST' }),
    onError: (error) => setToast(refreshToast(error)),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['card', session?.address] }),
        client.invalidateQueries({ queryKey: ['holdings', session?.address] }),
      ]),
  })
  return {
    refresh: () => {
      if (!mutation.isPending) mutation.mutate()
    },
    refreshing: mutation.isPending,
    toast,
  }
}
