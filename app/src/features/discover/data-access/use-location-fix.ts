import type { LatLng } from '@tailseek/sdk'
import * as Location from 'expo-location'
import { useCallback, useEffect, useState } from 'react'
import { AppState, Linking } from 'react-native'

const FIX_TIMEOUT_MS = 15_000

/** `needs`: never asked, or asked and can ask again. `blocked`: the user chose "don't ask again"; only Settings helps. */
type LocationFix = { accuracyM?: number; fix?: LatLng; status: 'asking' | 'blocked' | 'error' | 'needs' | 'ready' }

/**
 * Checks the foreground permission without prompting, then takes one fix. The prompt only comes from `ask()`, after the
 * screen has said why. The fix stays on the phone.
 */
export function useLocationFix() {
  const [state, setState] = useState<LocationFix>({ status: 'asking' })
  const [tick, setTick] = useState(0)
  const [prompt, setPrompt] = useState(false)
  const refresh = useCallback(() => {
    setState({ status: 'asking' })
    setTick((n) => n + 1)
  }, [])

  useEffect(() => {
    let live = true
    const set = (s: LocationFix) => live && setState(s)
    ;(async () => {
      try {
        const { canAskAgain, granted } = prompt
          ? await Location.requestForegroundPermissionsAsync()
          : await Location.getForegroundPermissionsAsync()
        if (!granted) return set({ status: canAskAgain ? 'needs' : 'blocked' })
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
  }, [tick, prompt])

  /** Shows the system prompt when Android still allows it, else opens the app's settings. */
  const ask = useCallback(() => {
    if (state.status === 'blocked') return void Linking.openSettings()
    setPrompt(true)
    setTick((n) => n + 1)
  }, [state.status])

  // Back from the system settings after granting: look again.
  const denied = state.status === 'blocked' || state.status === 'needs'
  useEffect(() => {
    if (!denied) return
    const sub = AppState.addEventListener('change', (next) => next === 'active' && refresh())
    return () => sub.remove()
  }, [denied, refresh])

  return { ...state, ask, refresh }
}
