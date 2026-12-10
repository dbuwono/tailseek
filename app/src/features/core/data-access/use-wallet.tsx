import { SeekerConnect, type StoredAuthorization } from '@solana-mobile/seeker-connect-react-native'
import { getTransactionEncoder, type Address, type SignatureBytes, type TransactionSendingSigner } from '@solana/kit'
import type { SignInInput } from '@tailseek/sdk'
import { MobileWalletProvider, useMobileWallet } from '@wallet-ui/react-native-kit'
import { createContext, type PropsWithChildren, use, useEffect, useMemo, useState } from 'react'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { APP_CLUSTER } from '@/features/cluster/data-access/cluster-store'
import { probeOr, walletPath } from '@/features/core/util/wallet-path'

export type WalletAccount = { address: Address }

type Wallet = {
  account: WalletAccount | undefined
  connect: () => Promise<unknown>
  disconnect: () => Promise<void>
  getTransactionSigner: (address: Address, minContextSlot: bigint) => TransactionSendingSigner
  signIn: (input: SignInInput) => Promise<{ address: string; signature: Uint8Array; signedMessage: Uint8Array }>
}

/**
 * The Seeker wallet ends the session for a custom-scheme URI, so both paths name the app by its https backend URL. The
 * wallet shows that domain and checks it for scams before a sign: it must be our own domain, never a shared host's
 * subdomain. The icon is served at the domain's root.
 */
const identity = { icon: 'icon.png', name: 'Tailseek', uri: API_URL }
const seekerConfig = { chain: APP_CLUSTER.id, identity }

type Probe = { path: 'mwa' } | { path: 'seeker'; restored: StoredAuthorization | null }

async function probe(): Promise<Probe> {
  await SeekerConnect.configure(seekerConfig)
  if (walletPath(await SeekerConnect.walletAvailability()) === 'mwa') return { path: 'mwa' }
  return { path: 'seeker', restored: await SeekerConnect.restore() }
}

const WalletContext = createContext<Wallet | null>(null)

/** Picks the wallet path once on start (see `walletPath`); a failed or late probe keeps MWA (`probeOr`). */
export function WalletProvider({ children }: PropsWithChildren) {
  const [picked, setPicked] = useState<Probe>()
  useEffect(() => {
    void probeOr<Probe>(probe(), { path: 'mwa' }).then(setPicked)
  }, [])

  if (!picked) return null
  if (picked.path === 'seeker') return <SeekerWallet restored={picked.restored}>{children}</SeekerWallet>
  return (
    <MobileWalletProvider cluster={APP_CLUSTER} identity={identity}>
      <MwaWallet>{children}</MwaWallet>
    </MobileWalletProvider>
  )
}

function MwaWallet({ children }: PropsWithChildren) {
  const { account, connect, disconnect, getTransactionSigner, signIn } = useMobileWallet()
  const value = useMemo<Wallet>(
    () => ({
      account,
      connect,
      disconnect,
      getTransactionSigner,
      signIn: async (input) => {
        const output = await signIn(input)
        return { address: output.account.address, signature: output.signature, signedMessage: output.signedMessage }
      },
    }),
    [account, connect, disconnect, getTransactionSigner, signIn],
  )
  return <WalletContext value={value}>{children}</WalletContext>
}

function SeekerWallet({ children, restored }: PropsWithChildren<{ restored: StoredAuthorization | null }>) {
  const [authorization, setAuthorization] = useState(restored)
  const value = useMemo<Wallet>(() => {
    /** The SDK may forget the authorization when a call fails (a revoked token), so re-read it before rethrowing. */
    async function seeker<T>(call: () => Promise<T>): Promise<T> {
      try {
        return await call()
      } catch (error) {
        setAuthorization(await SeekerConnect.restore().catch(() => null))
        throw error
      }
    }
    const address = authorization?.accounts[0]?.address as Address | undefined
    return {
      account: address ? { address } : undefined,
      connect: () => seeker(async () => setAuthorization(await SeekerConnect.connect())),
      disconnect: () =>
        seeker(async () => {
          await SeekerConnect.disconnect()
          setAuthorization(null)
        }),
      getTransactionSigner: (signer, minContextSlot) => ({
        address: signer,
        signAndSendTransactions: (transactions) =>
          seeker(
            async () =>
              (await SeekerConnect.signAndSendTransactions(
                transactions.map((transaction) => new Uint8Array(getTransactionEncoder().encode(transaction))),
                { minContextSlot: Number(minContextSlot) },
              )) as SignatureBytes[],
          ),
      }),
      signIn: (input) =>
        seeker(async () => {
          const output = await SeekerConnect.signIn(input)
          setAuthorization(await SeekerConnect.restore())
          return output
        }),
    }
  }, [authorization])
  return <WalletContext value={value}>{children}</WalletContext>
}

/** The connected wallet, on whichever path `WalletProvider` picked. */
export function useWallet(): Wallet {
  const wallet = use(WalletContext)
  if (!wallet) throw new Error('useWallet needs WalletProvider')
  return wallet
}
