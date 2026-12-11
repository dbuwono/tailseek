import type { JoinRequest, JoinResponse, Preset } from '@tailseek/sdk'
import * as Location from 'expo-location'

import { takeFix } from '@/features/discover/data-access/take-fix'
import { publishFix } from '@/features/discover/data-access/use-public-rooms'

/** Keep precise coordinates out of logs and cache keys so join is the only request that sends them. */
export async function joinWithFix(
  authFetch: <T>(path: string, init?: { body?: unknown; method?: string }) => Promise<T>,
  roomId: string,
  preset: Preset,
): Promise<JoinResponse> {
  const { mocked, shared } = await takeFix(Location.Accuracy.Highest)
  publishFix(shared)
  const body: JoinRequest = { accuracyM: shared.accuracyM, ...shared.fix, mocked, preset }
  return authFetch<JoinResponse>(`/rooms/${roomId}/join`, { body })
}
