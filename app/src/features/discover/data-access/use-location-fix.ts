import type { LatLng } from '@tailseek/sdk'
import * as Location from 'expo-location'
import { useIsFocused } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Linking } from 'react-native'

const FIX_TIMEOUT_MS = 15_000
/** While Discover is on top, the fix is taken again this often, so "inside" follows you. */
const RETAKE_MS = 60_000

/** The system prompt when Android still allows it, else the app's settings. Used where no location hook runs. */
export async function askLocationPermission() {
  const { canAskAgain, granted } = await Location.getForegroundPermissionsAsync()
  if (granted) return true
  if (!canAskAgain) {
    void Linking.openSettings()
    return false
  }
  return (await Location.requestForegroundPermissionsAsync()).granted
}

/** `needs`: never asked, or asked and can ask again. `blocked`: the user chose "don't ask again"; only Settings helps. */
type LocationFix = {
  accuracyM?: number
  at?: number
  fix?: LatLng
  status: 'asking' | 'blocked' | 'error' | 'needs' | 'ready'
}

/**
 * Checks the foreground permission without prompting, then takes one fix. The prompt only comes from `ask()`, after the
 * screen has said why. The fix stays on the phone.
 */
export function useLocationFix() {
  const [state, setState] = useState<LocationFix>({ status: 'asking' })
  const [tick, setTick] = useState(0)
  // Set only by `ask()`, and used up by the next run: a refresh never shows the system dialog.
  const prompt = useRef(false)
  const quiet = useRef(false)
  const refresh = useCallback(() => {
    quiet.current = false
    setState({ status: 'asking' })
    setTick((n) => n + 1)
  }, [])

  useEffect(() => {
    let live = true
    const at = Date.now()
    const wantPrompt = prompt.current
    prompt.current = false
    const set = (s: LocationFix) => live && setState(s)
    ;(async () => {
      try {
        const { canAskAgain, granted } = wantPrompt
          ? await Location.requestForegroundPermissionsAsync()
          : await Location.getForegroundPermissionsAsync()
        if (!granted) return set({ status: canAskAgain ? 'needs' : 'blocked' })
        const { coords } = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), FIX_TIMEOUT_MS)),
        ])
        set({
          accuracyM: coords.accuracy ?? undefined,
          at,
          fix: { lat: coords.latitude, lng: coords.longitude },
          status: 'ready',
        })
      } catch {
        // A quiet retake that fails keeps the last fix on screen.
        if (!quiet.current) set({ status: 'error' })
      }
    })()
    return () => {
      live = false
    }
  }, [tick])

  // Take the fix again when Discover comes back to the front and once a minute while it is there. The first run is the mount.
  const focused = useIsFocused()
  const first = useRef(true)
  useEffect(() => {
    if (!focused) return
    const retake = () => {
      quiet.current = true
      setTick((n) => n + 1)
    }
    if (first.current) first.current = false
    else retake()
    const id = setInterval(retake, RETAKE_MS)
    return () => clearInterval(id)
  }, [focused])

  /** Shows the system prompt when Android still allows it, else opens the app's settings. */
  const ask = useCallback(() => {
    if (state.status === 'blocked') return void Linking.openSettings()
    quiet.current = false
    prompt.current = true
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
