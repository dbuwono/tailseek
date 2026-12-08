import { SolanaMobileWalletAdapterError } from '@solana-mobile/mobile-wallet-adapter-protocol'
import type { ConfirmHandshakeResponse, HandshakeResponse, HandshakeStatus } from '@tailseek/sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useEffect, useRef, useState } from 'react'
import { createSolanaDevnet, useMobileWallet } from '@wallet-ui/react-native-kit'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { createSolanaClient } from '@/features/cluster/data-access/create-solana-client'
import { DEFAULT_CLUSTERS } from '@/features/cluster/data-access/cluster-store'
import { findMemoSignature } from '@/features/rooms/util/find-memo-signature'
import { CONFIRM_RETRY_MS, handshakeErrorMessage, NOT_ON_DEVNET } from '@/features/rooms/util/handshake-error'
import { executeWalletSignAndSendTransaction } from '@/features/wallet/util/execute-wallet-sign-and-send-transaction'

/** `status` is null from the moment the memo is signed until the server has counted it. */
export type HandshakeData = { handshakeId: string; signature: string; status: HandshakeStatus | null }
export type HandshakePhase = 'idle' | 'signing' | 'confirming'

const DEVNET = DEFAULT_CLUSTERS.find((c) => c.id === 'solana:devnet')!
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Confirms the signature, asking again after 2, 4 and 8 seconds while the server cannot see the transaction yet. */
async function confirmWithRetry(post: () => Promise<ConfirmHandshakeResponse>): Promise<HandshakeStatus> {
  for (const delay of [...CONFIRM_RETRY_MS, null]) {
    try {
      return (await post()).status
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'tx_not_found')) throw error
      if (delay === null) throw Object.assign(new Error(NOT_ON_DEVNET), { code: 'tx_not_found' })
      await wait(delay)
    }
  }
  throw new Error(NOT_ON_DEVNET)
}

/**
 * The handshake of one accepted wave, kept in `['handshake', waveId]`. `start` asks for the memo, signs it on devnet
 * with the signed-in wallet account, and confirms the signature; the socket turns `waiting` into `complete`. A
 * wallet that closes its session after sending is looked up on devnet by memo before giving up. A confirm that
 * failed after signing is retried without signing again.
 */
export function useHandshake(waveId: string) {
  const client = useQueryClient()
  const { authFetch } = useSession()
  const wallet = useMobileWallet()
  const key = ['handshake', waveId]
  const [phase, setPhase] = useState<HandshakePhase>('idle')
  const { data } = useQuery<HandshakeData | null>({
    enabled: false,
    queryFn: () => Promise.resolve(null),
    queryKey: key,
  })

  const signMemo = async (memo: string): Promise<string> => {
    const account = wallet.account
    if (!account) throw new Error('No wallet account.')
    const devnet = createSolanaClient(createSolanaDevnet({ label: DEVNET.label, url: DEVNET.url }))
    try {
      return await executeWalletSignAndSendTransaction({
        account,
        client: devnet,
        getTransactionSigner: wallet.getTransactionSigner,
        text: memo,
      })
    } catch (error) {
      if (!(error instanceof SolanaMobileWalletAdapterError && error.code === 'ERROR_SESSION_CLOSED')) throw error
      const infos = await devnet.rpc.getSignaturesForAddress(account.address, { limit: 10 }).send()
      const found = findMemoSignature(
        infos.map((i) => ({ memo: i.memo, signature: i.signature })),
        memo,
      )
      if (!found) throw error
      return found
    }
  }

  const start = useMutation<void, Error>({
    mutationFn: async () => {
      try {
        let current = client.getQueryData<HandshakeData | null>(key) ?? null
        if (current?.status) return
        if (!current) {
          setPhase('signing')
          const { handshakeId, memo } = await authFetch<HandshakeResponse>('/handshakes', { body: { waveId } })
          const signature = await signMemo(memo)
          current = { handshakeId, signature, status: null }
          client.setQueryData<HandshakeData>(key, current)
        }
        setPhase('confirming')
        const { handshakeId, signature } = current
        const status = await confirmWithRetry(() =>
          authFetch<ConfirmHandshakeResponse>(`/handshakes/${handshakeId}/confirm`, {
            body: { txSignature: signature },
          }),
        )
        client.setQueryData<HandshakeData>(key, { handshakeId, signature, status })
      } finally {
        setPhase('idle')
      }
    },
  })

  const status = data?.status ?? null
  const before = useRef(status)
  useEffect(() => {
    if (status === 'complete' && before.current !== 'complete') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    }
    before.current = status
  }, [status])

  return {
    error: start.isError ? handshakeErrorMessage(start.error) : null,
    phase,
    signature: data?.signature ?? null,
    start: () => start.mutate(),
    status,
  }
}
