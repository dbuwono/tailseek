import type { LatLng } from '@tailseek/sdk'
import * as Location from 'expo-location'
import { useCallback, useEffect, useState } from 'react'
import { AppState } from 'react-native'

const FIX_TIMEOUT_MS = 15_000

type LocationFix = { accuracyM?: number; fix?: LatLng; status: 'asking' | 'denied' | 'error' | 'ready' }

/** Foreground permission, then one fix. The fix stays on the phone. */
export function useLocationFix() {
  const [state, setState] = useState<LocationFix>({ status: 'asking' })
  const [tick, setTick] = useState(0)
  const refresh = useCallback(() => {
    setState({ status: 'asking' })
    setTick((n) => n + 1)
  }, [])

  useEffect(() => {
    let live = true
    const set = (s: LocationFix) => live && setState(s)
    ;(async () => {
      try {
        const { granted } = await Location.requestForegroundPermissionsAsync()
        if (!granted) return set({ status: 'denied' })
        const { coords } = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), FIX_TIMEOUT_MS)),
        ])
        set({
          accuracyM: coords.accuracy ?? undefined,
          fix: { lat: coords.latitude, lng: coords.longitude },
          status: 'ready',
        })
      } catch {
        set({ status: 'error' })
      }
    })()
    return () => {
      live = false
    }
  }, [tick])

  // Back from the system settings after granting: look again.
  const denied = state.status === 'denied'
  useEffect(() => {
    if (!denied) return
    const sub = AppState.addEventListener('change', (next) => next === 'active' && refresh())
    return () => sub.remove()
  }, [denied, refresh])

  return { ...state, refresh }
}
