import type { Profile } from '@tailseek/sdk'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { createContext, type PropsWithChildren, use, useEffect, useState } from 'react'
import { createMMKV } from 'react-native-mmkv'

import { ApiError, apiFetch } from '@/features/auth/data-access/api-fetch'
import { APP_STORAGE_ID } from '@/features/cluster/data-access/create-cluster-props'
import { clearHandshakes } from '@/features/rooms/data-access/handshake-store'
import { clearJoined } from '@/features/rooms/data-access/joined-store'
import { createMmkvCache } from '@/features/cluster/data-access/mmkv-cache'

/** The backend keeps a session 24 h (`SESSION_TTL_MS` in backend/src/auth/sessions.ts); we drop ours 5 min earlier. */
const SESSION_TTL_MS = 24 * 60 * 60 * 1000 - 5 * 60 * 1000

/** `pickerDone`: this wallet has been through the token picker, so a new sign-in goes straight in. */
export type Session = { address: string; expiresAt: number; pickerDone: boolean; profile: Profile; token: string }

const storage = createMMKV({ id: APP_STORAGE_ID })
const sessionCache = createMmkvCache<Session>({ storage, storageKey: 'tailseek:session' })
const pickedCache = createMmkvCache<Record<string, string[]>>({ storage, storageKey: 'tailseek:picked' })

/** The hiddenTokens each wallet saved from the picker. An old stored array (earlier shape) counts as nothing. */
function picked(): Record<string, string[]> {
  const stored: unknown = pickedCache.get()
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, string[]>) : {}
}

/** Call after the picker's save succeeded. */
export function rememberPicked(address: string, hiddenTokens: string[]) {
  pickedCache.set({ ...picked(), [address]: hiddenTokens })
}

/** Forgets the picker choice saved for a wallet, after its account is deleted. */
export function forgetPicked(address: string) {
  const { [address]: _gone, ...rest } = picked()
  pickedCache.set(rest)
}

/** A fresh session after `/auth/verify`. The picker is skipped only when the server still holds what this device saved. */
export function newSession(address: string, token: string, profile: Profile): Session {
  const saved = picked()[address]
  const pickerDone =
    saved !== undefined &&
    saved.length === profile.hiddenTokens.length &&
    saved.every((token) => profile.hiddenTokens.includes(token))
  return { address, expiresAt: Date.now() + SESSION_TTL_MS, pickerDone, profile, token }
}

const SessionContext = createContext<{
  deleting: boolean
  session: Session | null
  setDeleting: (d: boolean) => void
  setSession: (s: Session | null) => void
} | null>(null)

/** The backend session, kept in MMKV so a restart does not ask for a new signature; dropped when it expires. */
export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setState] = useState<Session | null>(() => {
    const stored = sessionCache.get()
    return stored && stored.expiresAt > Date.now() ? stored : null
  })
  const [deleting, setDeleting] = useState(false)
  const setSession = (next: Session | null) => {
    if (next) sessionCache.set(next)
    else {
      sessionCache.clear()
      clearJoined()
      clearHandshakes()
    }
    setState(next)
  }
  useEffect(() => {
    if (!session) return
    const id = setTimeout(() => setState(null), Math.max(0, session.expiresAt - Date.now()))
    return () => clearTimeout(id)
  }, [session])

  return <SessionContext value={{ deleting, session, setDeleting, setSession }}>{children}</SessionContext>
}

/**
 * The live session: it belongs to the connected account and has not expired, else null. `signOut` drops it and
 * disconnects the wallet. `authFetch` is `apiFetch` with the token; on `unauthorized` or `session_expired` it drops
 * the session, so the layout shows sign-in again with the wallet still connected.
 */
export function useSession() {
  const context = use(SessionContext)
  if (!context) throw new Error('useSession needs SessionProvider')
  const { account, disconnect } = useMobileWallet()
  const { deleting, session, setDeleting, setSession } = context
  const live = session && session.address === account?.address ? session : null

  async function authFetch<T>(path: string, init: { body?: unknown; method?: string } = {}): Promise<T> {
    if (!live) throw new ApiError('unauthorized', 'Sign in first.')
    try {
      return await apiFetch<T>(path, { ...init, token: live.token })
    } catch (error) {
      const dead = error instanceof ApiError && (error.code === 'unauthorized' || error.code === 'session_expired')
      if (dead && sessionCache.get()?.token === live.token) setSession(null)
      throw error
    }
  }

  return {
    authFetch,
    deleting,
    profile: live?.profile ?? null,
    session: live,
    setDeleting,
    setSession,
    signOut: async () => {
      setSession(null)
      await disconnect()
    },
    token: live?.token ?? null,
  }
}
