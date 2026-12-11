import { useRouter } from 'expo-router'

export function useBackOrHome() {
  const router = useRouter()
  return () => (router.canGoBack() ? router.back() : router.replace('/'))
}
