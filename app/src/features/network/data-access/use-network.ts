import type { NetworkResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

export function useNetwork() {
  const { authFetch, session } = useSession()
  return useQuery({
    enabled: !!session,
    queryFn: () => authFetch<NetworkResponse>('/me/network'),
    queryKey: ['network', session?.address],
    retry: false,
  })
}
