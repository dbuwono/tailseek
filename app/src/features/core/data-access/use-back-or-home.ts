import { useRouter } from 'expo-router'

/** Goes back, or to the map when this screen was opened first (a deep link). */
export function useBackOrHome() {
  const router = useRouter()
  return () => (router.canGoBack() ? router.back() : router.replace('/'))
}
