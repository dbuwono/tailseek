import type { ConfigResponse, DemoCrewResponse } from '@tailseek/sdk'
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { APP_IS_MAINNET } from '@/features/cluster/data-access/cluster-store'

const config = queryOptions({
  queryFn: () => apiFetch<ConfigResponse>('/config'),
  queryKey: ['config'],
  retry: false,
  staleTime: Infinity,
})

/** True when this server has the demo crew on (`GET /config`); false while it loads or when it does not answer. */
export function useDemoCrewOn(): boolean {
  return useQuery(config).data?.demoCrew === true
}

/** A server on another cluster fails every handshake confirm with `tx_not_found` and never says why. */
export function useClusterMismatch(): boolean {
  const cluster = useQuery(config).data?.cluster
  return cluster !== undefined && (cluster === 'mainnet') !== APP_IS_MAINNET
}

/** Adds the three demo people to the room, once per room. They arrive in the member list over the room socket. */
export function useAddDemoCrew(roomId: string) {
  const { authFetch } = useSession()
  return useMutation({
    mutationFn: () => authFetch<DemoCrewResponse>(`/rooms/${roomId}/demo-crew`, { method: 'POST' }),
  })
}
