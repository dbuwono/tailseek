import { type Href, useRouter, useSegments } from 'expo-router'

/**
 * Opens a person's profile in the stack of the tab you are in, so Back returns to where you were. Every tab has the
 * route; the typed routes cannot see that from a segment, hence the cast.
 */
export function useOpenProfile() {
  const router = useRouter()
  const [tab] = useSegments()
  return (address: string) => router.push(`/${tab}/profile/${address}` as Href)
}

/** Opens a room's recap in the stack of the tab you are in. `replace` swaps the screen you are on, e.g. a closed room. */
export function useOpenRecap() {
  const router = useRouter()
  const [tab] = useSegments()
  return (roomId: string, how: 'push' | 'replace' = 'push') => router[how](`/${tab}/recap/${roomId}` as Href)
}
