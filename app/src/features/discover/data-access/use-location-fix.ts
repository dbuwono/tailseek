import type { LatLng } from '@tailseek/sdk'
import * as Location from 'expo-location'
import { useIsFocused } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Linking } from 'react-native'

import { takeFix } from '@/features/discover/data-access/take-fix'

/** While Discover is on top, the fix is taken again this often (and when it comes back to the front), so "inside" follows you. */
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
 * screen has said why. `ask()` sets a flag the next run uses up, so a refresh never shows the system dialog. A quiet
 * retake that fails keeps the last fix on screen. The exact fix is sent only by join and create; the map asks for rooms by grid cell.
 */
export function useLocationFix() {
  const [state, setState] = useState<LocationFix>({ status: 'asking' })
  const [tick, setTick] = useState(0)
  const prompt = useRef(false)
  const quiet = useRef(false)
  const refresh = useCallback(() => {
    quiet.current = false
    setState({ status: 'asking' })
    setTick((n) => n + 1)
  }, [])

  useEffect(() => {
    let live = true
    const wantPrompt = prompt.current
    prompt.current = false
    const set = (s: LocationFix) => live && setState(s)
    ;(async () => {
      try {
        const { canAskAgain, granted } = wantPrompt
          ? await Location.requestForegroundPermissionsAsync()
          : await Location.getForegroundPermissionsAsync()
        if (!granted) return set({ status: canAskAgain ? 'needs' : 'blocked' })
        const { shared } = await takeFix(Location.Accuracy.High)
        set({ ...shared, status: 'ready' })
      } catch {
        if (!quiet.current) set({ status: 'error' })
      }
    })()
    return () => {
      live = false
    }
  }, [tick])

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

  const denied = state.status === 'blocked' || state.status === 'needs'
  useEffect(() => {
    if (!denied) return
    const sub = AppState.addEventListener('change', (next) => next === 'active' && refresh())
    return () => sub.remove()
  }, [denied, refresh])

  return { ...state, ask, refresh }
}
