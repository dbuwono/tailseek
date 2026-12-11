import { useFocusEffect } from 'expo-router'
import { setStatusBarStyle } from 'expo-status-bar'
import { useEffect } from 'react'

import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'

const dark = () => {
  setStatusBarStyle('dark', true)
  return () => setStatusBarStyle('light', true)
}

/** Follow tab focus because hidden tabs stay mounted and can otherwise override the status bar. */
export function useDarkStatusBar() {
  const inTabs = useTabBarSpace() > 0
  useFocusEffect(dark)
  useEffect(() => (inTabs ? undefined : dark()), [inTabs])
}
