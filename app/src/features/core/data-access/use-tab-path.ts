import { useSegments } from 'expo-router'

/**
 * Opens a screen in the current tab stack so Back returns to the previous screen. Each tab stack must declare it.
 */
export function useTabPath() {
  const [tab] = useSegments()
  return (path: string) => `/${tab}${path}` as const
}
