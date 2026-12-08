import * as Location from 'expo-location'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { AppState } from 'react-native'

import { publishFix } from '@/features/discover/data-access/use-public-rooms'

const WATCH_MS = 10_000
const WATCH_METERS = 10

/**
 * While the room screen is mounted and the app is in the foreground, watches the position and keeps the shared fix
 * fresh. It never asks for permission, never runs in the background, and the position stays on the phone.
 */
export function usePresence() {
  const client = useQueryClient()
  useEffect(() => {
    let live = true
    let watch: Location.LocationSubscription | null = null
    const stop = () => {
      watch?.remove()
      watch = null
    }
    const start = async () => {
      if (watch) return
      try {
        const { granted } = await Location.getForegroundPermissionsAsync()
        if (!granted || !live || AppState.currentState !== 'active' || watch) return
        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: WATCH_METERS, timeInterval: WATCH_MS },
          ({ coords }) =>
            publishFix(client, {
              accuracyM: coords.accuracy ?? 9999,
              at: Date.now(),
              fix: { lat: coords.latitude, lng: coords.longitude },
            }),
        )
        if (live && !watch && AppState.currentState === 'active') watch = sub
        else sub.remove()
      } catch {
        stop()
      }
    }
    if (AppState.currentState === 'active') void start()
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void start()
      else stop()
    })
    return () => {
      live = false
      sub.remove()
      stop()
    }
  }, [client])
}
