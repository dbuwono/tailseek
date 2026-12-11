import { useStore } from '@nanostores/react'
import { useIsFocused } from 'expo-router'
import type { LatLng, PublicRoom, PublicRoomsMapResponse, PublicRoomsResponse } from '@tailseek/sdk'
import {
  type InfiniteData,
  type Query,
  type QueryCache,
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { atom } from 'nanostores'
import { useCallback, useEffect, useSyncExternalStore } from 'react'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { IRL_INDEX_KEY } from '@/features/discover/data-access/use-irl-index'
import { UNKNOWN_ACCURACY_M } from '@/features/discover/util/fix-accuracy'
import { newestFix } from '@/features/discover/util/newest-fix'
import type { Bbox } from '@/features/discover/util/map-bbox'

const POLL_MS = 30_000
const PAGE_SIZE = 20
export const EXPLORE_KEY = ['rooms', 'explore']

/** `at`: when the request for this fix started; an older request never replaces a newer one. */
export type SharedFix = { accuracyM: number; at: number; fix: LatLng }

/** Poll only on focus because background tabs remain mounted. */
export function useMapRooms(bbox: Bbox | null) {
  const focused = useIsFocused()
  const { token } = useSession()
  return useQuery({
    enabled: bbox !== null,
    placeholderData: keepPreviousData,
    queryFn: () => apiFetch<PublicRoomsMapResponse>(`/rooms/public?bbox=${bbox!.join(',')}`, { token }),
    queryKey: ['rooms', 'map', bbox],
    refetchInterval: focused ? POLL_MS : false,
    retry: false,
  })
}

export function useExploreRooms() {
  const { token } = useSession()
  return useInfiniteQuery({
    getNextPageParam: (last: PublicRoomsResponse) => last.nextCursor,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      apiFetch<PublicRoomsResponse>(`/rooms/public?limit=${PAGE_SIZE}${pageParam ? `&cursor=${pageParam}` : ''}`, {
        token,
      }),
    queryKey: EXPLORE_KEY,
    retry: false,
  })
}

const latestMapRooms = (cache: QueryCache) =>
  cache
    .findAll({ queryKey: ['rooms', 'map'] })
    .reduce<Query | null>((best, q) => (q.state.dataUpdatedAt > (best?.state.dataUpdatedAt ?? 0) ? q : best), null)
    ?.state.data as PublicRoomsMapResponse | undefined

/** Reuse the map results so Explore can pin rooms the user is inside. */
export function useCachedMapRooms(): PublicRoom[] {
  const cache = useQueryClient().getQueryCache()
  const subscribe = useCallback(
    (notify: () => void) => cache.subscribe((event) => event.query.queryKey[1] === 'map' && notify()),
    [cache],
  )
  return useSyncExternalStore(subscribe, () => latestMapRooms(cache))?.rooms ?? []
}

export function useRefreshExplore(refetch: () => unknown) {
  const client = useQueryClient()
  return () => {
    client.setQueryData<InfiniteData<PublicRoomsResponse, string | null>>(
      EXPLORE_KEY,
      (data) => data && { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) },
    )
    void client.invalidateQueries({ queryKey: ['rooms', 'map'] })
    void client.invalidateQueries({ queryKey: IRL_INDEX_KEY })
    void client.invalidateQueries({ queryKey: ['top-tokens'] })
    void refetch()
  }
}

/** The one location fix, in memory only: the map, Explore and the sheets judge "inside" on the same one. */
const $fix = atom<SharedFix | null>(null)

export function usePublishFix(fix: LatLng | undefined, accuracyM: number | undefined, at: number | undefined) {
  useEffect(() => {
    if (fix) publishFix({ accuracyM: accuracyM ?? UNKNOWN_ACCURACY_M, at: at ?? Date.now(), fix })
  }, [fix, accuracyM, at])
}

export function publishFix(next: SharedFix) {
  $fix.set(newestFix($fix.get(), next))
}

/** Drops the held fix; the app calls it when the session ends, so the next user never sees it. */
export function clearFix() {
  $fix.set(null)
}

export function useSharedFix(): SharedFix | null {
  return useStore($fix)
}
