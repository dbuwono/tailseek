import type { ProfileView } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/features/auth/data-access/session-provider'

/** The profile of another person, from `/profiles/:address`. One cache entry per viewer and person. */
export function useProfile(address: string) {
  const { authFetch, session } = useSession()
  return useQuery({
    enabled: !!session && !!address,
    // An older backend may omit the lists; default them so the profile still renders.
    queryFn: () =>
      authFetch<ProfileView>(`/profiles/${encodeURIComponent(address)}`).then((p) => ({
        ...p,
        quotes: p.quotes ?? [],
        sharedTokens: p.sharedTokens ?? [],
      })),
    queryKey: ['profile', session?.address, address],
    retry: false,
  })
}
