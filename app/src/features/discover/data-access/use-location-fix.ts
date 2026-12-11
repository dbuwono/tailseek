import type { LatLng } from '@tailseek/sdk'
import * as Location from 'expo-location'
import { useIsFocused } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Linking } from 'react-native'

import { takeFix } from '@/features/discover/data-access/take-fix'

/** Refresh while Discover is visible so the inside indicator follows the user. */
const RETAKE_MS = 60_000

export async function askLocationPermission() {
  const { canAskAgain, granted } = await Location.getForegroundPermissionsAsync()
  if (granted) return true
  if (!canAskAgain) {
    void Linking.openSettings()
    return false
  }
  return (await Location.requestForegroundPermissionsAsync()).granted
}

type LocationFix = {
  accuracyM?: number
  at?: number
  fix?: LatLng
  status: 'asking' | 'blocked' | 'error' | 'needs' | 'ready'
}

/** Prompt only through the explicit action so foreground refreshes cannot raise a permission dialog. */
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
