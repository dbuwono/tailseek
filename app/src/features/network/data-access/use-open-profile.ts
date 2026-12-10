import { useRouter, useSegments } from 'expo-router'

/** Opens a person's profile in the stack of the tab you are in, so Back returns to where you were. */
export function useOpenProfile() {
  const router = useRouter()
  const [tab] = useSegments()
  return (address: string) => router.push(`/${tab}/profile/${address}`)
}
