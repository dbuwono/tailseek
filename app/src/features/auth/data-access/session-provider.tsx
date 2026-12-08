import type { Profile } from '@tailseek/sdk'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { createContext, type PropsWithChildren, use, useState } from 'react'
import { createMMKV } from 'react-native-mmkv'

import { APP_STORAGE_ID } from '@/features/cluster/data-access/create-cluster-props'
import { createMmkvCache } from '@/features/cluster/data-access/mmkv-cache'

/** `pickerDone`: the user has been through the token picker once, so later launches go straight in. */
export type Session = { address: string; pickerDone: boolean; profile: Profile; token: string }

const cache = createMmkvCache<Session>({
  storage: createMMKV({ id: APP_STORAGE_ID }),
  storageKey: 'tailseek:session',
})

const SessionContext = createContext<{ session: Session | null; setSession: (s: Session | null) => void } | null>(null)

/** The backend session, kept in MMKV so a restart does not ask for a new signature. */
export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setState] = useState<Session | null>(() => cache.get() ?? null)
  const setSession = (next: Session | null) => {
    if (next) cache.set(next)
    else cache.clear()
    setState(next)
  }
  return <SessionContext value={{ session, setSession }}>{children}</SessionContext>
}

export function useSession() {
  const context = use(SessionContext)
  if (!context) throw new Error('useSession needs SessionProvider')
  const { account, disconnect } = useMobileWallet()
  const { session, setSession } = context
  return {
    /** The session of the connected account only: a session of another wallet does not count. */
    session: session && session.address === account?.address ? session : null,
    setSession,
    /** Signing out drops the session and disconnects the wallet. */
    signOut: async () => {
      setSession(null)
      await disconnect()
    },
  }
}
