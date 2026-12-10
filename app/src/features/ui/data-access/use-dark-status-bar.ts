import { useFocusEffect } from 'expo-router'
import { setStatusBarStyle } from 'expo-status-bar'
import { useEffect } from 'react'

import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'

const dark = () => {
  setStatusBarStyle('dark', true)
  return () => setStatusBarStyle('light', true)
}

/**
 * Dark status bar icons for a light v3 screen. The app's default is light icons, set once in AppProviders for the
 * night screens. In the tabs the dark icons follow focus, because hidden tabs stay mounted; outside the tabs (Connect,
 * sign-in) there is no focus to follow, so they last while the screen is mounted. Drop this hook, and flip the default,
 * when the last night screen is gone.
 */
export function useDarkStatusBar() {
  const inTabs = useTabBarSpace() > 0
  useFocusEffect(dark)
  useEffect(() => (inTabs ? undefined : dark()), [inTabs])
}
