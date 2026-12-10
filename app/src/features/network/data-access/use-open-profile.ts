import { useRouter, useSegments } from 'expo-router'

/** Opens a person's profile in the stack of the tab you are in, so Back returns to where you were. */
export function useOpenProfile() {
  const router = useRouter()
  const [tab] = useSegments()
  return (address: string) => router.push(`/${tab}/profile/${address}`)
}

/** Opens a room's recap in the stack of the tab you are in. `replace` swaps the screen you are on, e.g. a closed room. */
export function useOpenRecap() {
  const router = useRouter()
  const [tab] = useSegments()
  return (roomId: string, how: 'push' | 'replace' = 'push') => router[how](`/${tab}/recap/${roomId}`)
}
