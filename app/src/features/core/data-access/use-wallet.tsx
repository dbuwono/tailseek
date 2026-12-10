import { SeekerConnect, type StoredAuthorization } from '@solana-mobile/seeker-connect-react-native'
import { getTransactionEncoder, type Address, type SignatureBytes, type TransactionSendingSigner } from '@solana/kit'
import type { SignInInput } from '@tailseek/sdk'
import { MobileWalletProvider, useMobileWallet } from '@wallet-ui/react-native-kit'
import { createContext, type PropsWithChildren, use, useEffect, useState } from 'react'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { APP_CLUSTER } from '@/features/cluster/data-access/cluster-store'
import { walletPath } from '@/features/core/util/wallet-path'

export type WalletAccount = { address: Address }

type Wallet = {
  account: WalletAccount | undefined
  connect: () => Promise<unknown>
  disconnect: () => Promise<void>
  getTransactionSigner: (address: Address, minContextSlot: bigint) => TransactionSendingSigner
  signIn: (input: SignInInput) => Promise<{ address: string; signature: Uint8Array; signedMessage: Uint8Array }>
}

/** The Seeker wallet ends the session for a custom-scheme URI, so both paths name the app by its https backend URL. */
const identity = { name: 'Irbis', uri: API_URL }
const seekerConfig = { chain: APP_CLUSTER.id, identity }

type Probe = { path: 'mwa' } | { path: 'seeker'; restored: StoredAuthorization | null }

async function probe(): Promise<Probe> {
  try {
    await SeekerConnect.configure(seekerConfig)
    if (walletPath(await SeekerConnect.walletAvailability()) === 'mwa') return { path: 'mwa' }
    return { path: 'seeker', restored: await SeekerConnect.restore() }
  } catch {
    return { path: 'mwa' }
  }
}

const WalletContext = createContext<Wallet | null>(null)

/** Picks the wallet path once on start (see `walletPath`) and renders nothing until it is known. */
export function WalletProvider({ children }: PropsWithChildren) {
  const [picked, setPicked] = useState<Probe>()
  useEffect(() => {
    void probe().then(setPicked)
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
  const value: Wallet = {
    account,
    connect,
    disconnect,
    getTransactionSigner,
    signIn: async (input) => {
      const output = await signIn(input)
      return { address: output.account.address, signature: output.signature, signedMessage: output.signedMessage }
    },
  }
  return <WalletContext value={value}>{children}</WalletContext>
}

function SeekerWallet({ children, restored }: PropsWithChildren<{ restored: StoredAuthorization | null }>) {
  const [authorization, setAuthorization] = useState(restored)
  const address = authorization?.accounts[0]?.address as Address | undefined
  const value: Wallet = {
    account: address ? { address } : undefined,
    connect: async () => setAuthorization(await SeekerConnect.connect()),
    disconnect: async () => {
      await SeekerConnect.disconnect()
      setAuthorization(null)
    },
    getTransactionSigner: (signer, minContextSlot) => ({
      address: signer,
      signAndSendTransactions: async (transactions) =>
        (await SeekerConnect.signAndSendTransactions(
          transactions.map((transaction) => new Uint8Array(getTransactionEncoder().encode(transaction))),
          { minContextSlot: Number(minContextSlot) },
        )) as SignatureBytes[],
    }),
    signIn: async (input) => {
      const output = await SeekerConnect.signIn(input)
      setAuthorization(await SeekerConnect.restore())
      return output
    },
  }
  return <WalletContext value={value}>{children}</WalletContext>
}

/** The connected wallet, on whichever path `WalletProvider` picked. */
export function useWallet(): Wallet {
  const wallet = use(WalletContext)
  if (!wallet) throw new Error('useWallet needs WalletProvider')
  return wallet
}
