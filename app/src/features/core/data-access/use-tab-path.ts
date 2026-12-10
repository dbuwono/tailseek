import { useSegments } from 'expo-router'

/**
 * Prefixes a screen path with the tab you are in, so the screen opens in that tab's own stack and Back returns to
 * where you were. Every tab's stack must declare the screen (Discover and Explore share one folder; Feed and Me carry
 * their own copy).
 */
export function useTabPath() {
  const [tab] = useSegments()
  return (path: string) => `/${tab}${path}` as const
}
