import type { ConfigResponse, DemoCrewResponse } from '@tailseek/sdk'
import { useMutation, useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'

/** True when this server has the demo crew on (`GET /config`); false while it loads or when it does not answer. */
export function useDemoCrewOn(): boolean {
  const { data } = useQuery({
    queryFn: () => apiFetch<ConfigResponse>('/config'),
    queryKey: ['config'],
    retry: false,
    staleTime: Infinity,
  })
  return data?.demoCrew === true
}

/** Adds the three demo people to the room, once per room. They arrive in the member list over the room socket. */
export function useAddDemoCrew(roomId: string) {
  const { authFetch } = useSession()
  return useMutation({
    mutationFn: () => authFetch<DemoCrewResponse>(`/rooms/${roomId}/demo-crew`, { method: 'POST' }),
  })
}
