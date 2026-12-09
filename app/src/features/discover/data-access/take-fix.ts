import * as Location from 'expo-location'

import type { SharedFix } from '@/features/discover/data-access/use-public-rooms'
import { FixTimeoutError, FixUnavailableError } from '@/features/discover/util/join-failure-message'
import { fixAccuracy, raceTimeout } from '@/features/discover/util/fix-accuracy'

const FIX_TIMEOUT_MS = 15_000

/**
 * Takes one fresh fix. Throws `FixUnavailableError` when location is off and `FixTimeoutError` after 15 s. An unknown
 * accuracy counts as the worst case, so the map, join and create judge "inside" the same way.
 */
export async function takeFix(accuracy: Location.LocationAccuracy): Promise<{ mocked: boolean; shared: SharedFix }> {
  if (!(await Location.getForegroundPermissionsAsync()).granted) throw new FixUnavailableError()
  const at = Date.now()
  const { coords, mocked } = await raceTimeout(
    Location.getCurrentPositionAsync({ accuracy }),
    FIX_TIMEOUT_MS,
    () => new FixTimeoutError(),
  )
  return {
    mocked: !!mocked,
    shared: { accuracyM: fixAccuracy(coords.accuracy), at, fix: { lat: coords.latitude, lng: coords.longitude } },
  }
}
