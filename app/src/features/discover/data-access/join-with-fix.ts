import type { JoinRequest, JoinResponse, Preset } from '@tailseek/sdk'
import type { QueryClient } from '@tanstack/react-query'
import * as Location from 'expo-location'

import { publishFix } from '@/features/discover/data-access/use-public-rooms'
import { FixTimeoutError, FixUnavailableError } from '@/features/discover/util/join-failure-message'

const FIX_TIMEOUT_MS = 15_000

/**
 * Takes one fresh high-accuracy fix and sends it in the join request. It is not logged and not in a query key; it also
 * goes into the in-memory shared fix, so the map agrees with what the server judges. It never navigates.
 */
export async function joinWithFix(
  client: QueryClient,
  authFetch: <T>(path: string, init?: { body?: unknown; method?: string }) => Promise<T>,
  roomId: string,
  preset: Preset,
): Promise<JoinResponse> {
  if (!(await Location.getForegroundPermissionsAsync()).granted) throw new FixUnavailableError()
  const at = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  const { coords, mocked } = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest }),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new FixTimeoutError()), FIX_TIMEOUT_MS)
    }),
  ]).finally(() => clearTimeout(timer))
  const accuracyM = coords.accuracy ?? 9999
  publishFix(client, { accuracyM, at, fix: { lat: coords.latitude, lng: coords.longitude } })
  const body: JoinRequest = { accuracyM, lat: coords.latitude, lng: coords.longitude, mocked: !!mocked, preset }
  return authFetch<JoinResponse>(`/rooms/${roomId}/join`, { body })
}
