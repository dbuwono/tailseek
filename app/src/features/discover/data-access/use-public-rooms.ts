import { useIsFocused } from 'expo-router'
import type { LatLng, PublicRoom, PublicRoomsMapResponse, PublicRoomsResponse } from '@tailseek/sdk'
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import type { Bbox } from '@/features/discover/util/map-bbox'

const POLL_MS = 30_000
const PAGE_SIZE = 20
const FIX_KEY = ['location-fix']

export type SharedFix = { accuracyM: number; fix: LatLng }

/** The live public rooms in the map view. It waits for the first bbox, and keeps the last rooms on screen while a pan loads. */
export function useMapRooms(bbox: Bbox | null) {
  const focused = useIsFocused()
  return useQuery({
    enabled: bbox !== null,
    placeholderData: keepPreviousData,
    queryFn: () => apiFetch<PublicRoomsMapResponse>(`/rooms/public?bbox=${bbox!.join(',')}`),
    queryKey: ['rooms', 'map', bbox],
    // Poll only while the screen that reads it is on top: tab screens stay attached in the background.
    refetchInterval: focused ? POLL_MS : false,
    retry: false,
  })
}

/** Explore pages: newest first, 20 at a time. No poll: pull-to-refresh refetches and starts again from page 1. */
export function useExploreRooms() {
  return useInfiniteQuery({
    getNextPageParam: (last: PublicRoomsResponse) => last.nextCursor,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      apiFetch<PublicRoomsResponse>(`/rooms/public?limit=${PAGE_SIZE}${pageParam ? `&cursor=${pageParam}` : ''}`),
    queryKey: ['rooms', 'explore'],
    retry: false,
  })
}

/** The rooms the map has loaded so far (any view still cached), so Explore can pin the ones you are inside. */
export function useCachedMapRooms(): PublicRoom[] {
  const client = useQueryClient()
  const seen = new Map<string, PublicRoom>()
  for (const [, data] of client.getQueriesData<PublicRoomsMapResponse>({ queryKey: ['rooms', 'map'] }))
    for (const room of data?.rooms ?? []) seen.set(room.id, room)
  return [...seen.values()]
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
