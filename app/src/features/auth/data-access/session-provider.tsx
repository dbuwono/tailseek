import type { Profile } from '@tailseek/sdk'
import { createContext, type PropsWithChildren, use, useEffect, useState } from 'react'

import { ApiError, apiFetch } from '@/features/auth/data-access/api-fetch'
import { createSession, hasPickedIn, parsePicked, restoreSession, type Session } from '@/features/auth/util/session'
import { createJsonCache } from '@/features/core/data-access/storage'
import { useWallet } from '@/features/core/data-access/use-wallet'
import { forgetPushToken } from '@/features/push/data-access/push-token'
import { clearHandshakes } from '@/features/rooms/data-access/handshake-store'
import { clearJoined } from '@/features/rooms/data-access/joined-store'

/** The backend keeps a session 24 h (`SESSION_TTL_MS` in backend/src/auth/sessions.ts); we drop ours 5 min earlier. */
const SESSION_TTL_MS = 24 * 60 * 60 * 1000 - 5 * 60 * 1000

export type { Session }

const sessionCache = createJsonCache<Session>('tailseek:session')
const pickedCache = createJsonCache<Record<string, string[]>>('tailseek:picked')

const picked = () => parsePicked(pickedCache.get())

/** This device has saved a picker choice for the wallet: it has been through onboarding before. */
export const hasPicked = (address: string) => hasPickedIn(picked(), address)

/** Call after the picker's save succeeded. */
export function rememberPicked(address: string, hiddenTokens: string[]) {
  pickedCache.set({ ...picked(), [address]: hiddenTokens })
}

/** Forgets the picker choice saved for a wallet, after its account is deleted. */
export function forgetPicked(address: string) {
  const { [address]: _gone, ...rest } = picked()
  pickedCache.set(rest)
}

/** A fresh session after `/auth/verify`. */
export const newSession = (address: string, token: string, profile: Profile): Session =>
  createSession(address, token, profile, picked()[address], Date.now() + SESSION_TTL_MS)

const SessionContext = createContext<{
  deleting: boolean
  session: Session | null
  setDeleting: (d: boolean) => void
  setSession: (s: Session | null) => void
} | null>(null)

/** The backend session, kept in MMKV so a restart does not ask for a new signature; dropped when it expires. */
export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setState] = useState<Session | null>(() => {
    const restored = restoreSession(sessionCache.get(), Date.now())
    if (!restored) sessionCache.clear()
    return restored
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
  const { account, disconnect } = useWallet()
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
      if (live) void apiFetch('/auth/session', { method: 'DELETE', token: live.token }).catch(() => undefined)
      await forgetPushToken()
      setSession(null)
      await disconnect()
    },
    token: live?.token ?? null,
  }
}
