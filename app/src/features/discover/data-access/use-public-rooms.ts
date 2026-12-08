import { useIsFocused } from 'expo-router'
import type { LatLng, PublicRoomsResponse } from '@tailseek/sdk'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

const POLL_MS = 30_000
const FIX_KEY = ['location-fix']

export type SharedFix = { accuracyM: number; fix: LatLng }

/** The live public rooms; Discover and Explore share this key, so there is one fetch. */
export function usePublicRooms() {
  const focused = useIsFocused()
  return useQuery({
    queryFn: () => apiFetch<PublicRoomsResponse>('/rooms/public'),
    queryKey: ['rooms', 'public'],
    // Poll only while the screen that reads it is on top: tab screens stay attached in the background.
    refetchInterval: focused ? POLL_MS : false,
    retry: false,
  })
}

/** Discover owns the one location fix; it hands it to Explore through the query cache, in memory only. */
export function usePublishFix(fix: LatLng | undefined, accuracyM: number | undefined) {
  const client = useQueryClient()
  useEffect(() => {
    if (fix) client.setQueryData<SharedFix>(FIX_KEY, { accuracyM: accuracyM ?? 0, fix })
  }, [client, fix, accuracyM])
}

export function useSharedFix(): SharedFix | null {
  return useQuery<SharedFix | null>({
    enabled: false,
    gcTime: Infinity, // nothing observes it while Explore is closed; it must outlive the 5 minute default
    initialData: null,
    queryFn: () => null,
    queryKey: FIX_KEY,
    staleTime: Infinity,
  }).data
}
