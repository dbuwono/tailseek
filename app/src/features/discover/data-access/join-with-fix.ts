import type { JoinRequest, JoinResponse, Preset } from '@tailseek/sdk'
import type { QueryClient } from '@tanstack/react-query'
import * as Location from 'expo-location'

import { takeFix } from '@/features/discover/data-access/take-fix'
import { publishFix } from '@/features/discover/data-access/use-public-rooms'

/**
 * Takes one fresh high-accuracy fix and sends it in the join request. It is not logged and not in a query key; it also
 * goes into the in-memory shared fix, so the map agrees with what the server judges. It never navigates.
 */
export async function joinWithFix(
  _client: QueryClient,
  authFetch: <T>(path: string, init?: { body?: unknown; method?: string }) => Promise<T>,
  roomId: string,
  preset: Preset,
): Promise<JoinResponse> {
  const { mocked, shared } = await takeFix(Location.Accuracy.Highest)
  publishFix(shared)
  const body: JoinRequest = { accuracyM: shared.accuracyM, ...shared.fix, mocked, preset }
  return authFetch<JoinResponse>(`/rooms/${roomId}/join`, { body })
}
