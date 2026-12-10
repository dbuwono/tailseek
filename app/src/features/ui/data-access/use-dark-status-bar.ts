import { useFocusEffect } from 'expo-router'
import { setStatusBarStyle } from 'expo-status-bar'
import { useCallback } from 'react'

/**
 * Dark status bar icons while this screen has focus, for a light v3 screen. The app's default is light icons, set once
 * in AppProviders for the night screens, and that comes back when the screen loses focus. Drop this hook, and flip the
 * default, when the last night screen is gone.
 */
export function useDarkStatusBar() {
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('dark', true)
      return () => setStatusBarStyle('light', true)
    }, []),
  )
}
