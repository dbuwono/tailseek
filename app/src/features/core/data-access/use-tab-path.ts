import { useSegments } from 'expo-router'

/** Route within the current tab so Back returns to the original screen. */
export function useTabPath() {
  const [tab] = useSegments()
  return (path: string) => `/${tab}${path}` as const
}
