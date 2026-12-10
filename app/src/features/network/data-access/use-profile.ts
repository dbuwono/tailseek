import type { ProfileView } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

/** The profile of another person, from `/profiles/:address`. One cache entry per viewer and person. */
export function useProfile(address: string) {
  const { authFetch, session } = useSession()
  return useQuery({
    enabled: !!session && !!address,
    queryFn: () => authFetch<ProfileView>(`/profiles/${encodeURIComponent(address)}`),
    queryKey: ['profile', session?.address, address],
    retry: false,
  })
}
