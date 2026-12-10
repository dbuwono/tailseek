import type { ConfirmHandshakeResponse, HandshakeResponse } from '@tailseek/sdk'
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useEffect, useRef } from 'react'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { APP_CLUSTER } from '@/features/cluster/data-access/cluster-store'
import { createSolanaClient, type SolanaClient } from '@/features/cluster/data-access/create-solana-client'
import { useWallet } from '@/features/core/data-access/use-wallet'
import { readHandshake, refreshed, saveHandshake } from '@/features/rooms/data-access/handshake-store'
import { findMemoSignature } from '@/features/rooms/util/find-memo-signature'
import { confirmWithRetry, type HandshakeData, keepComplete } from '@/features/rooms/util/handshake-confirm'
import {
  DROP_SIGNATURE_CODES,
  endedByUser,
  handshakeErrorMessage,
  isTransientError,
  mayHaveSent,
  memoStep,
  SIGNING_CANCELLED,
  STILL_CHECKING,
} from '@/features/rooms/util/handshake-error'
import { executeWalletSignAndSendTransaction } from '@/features/rooms/data-access/handshake-tx'

const LOOKUP_POLLS = 3
const LOOKUP_GAP_MS = 2000
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const rejected = new Set<string>()
const buzzed = new Set<string>()
/** Memo → last block height at which a send that may have landed can still land; no new signature until it passes. */
const pendingSends = new Map<string, bigint>()

const handshakeKey = (waveId: string) => ['handshake', waveId]

type AuthFetch = ReturnType<typeof useSession>['authFetch']

const confirmSignature = (authFetch: AuthFetch, handshakeId: string, signature: string) =>
  confirmWithRetry(
    () =>
      authFetch<ConfirmHandshakeResponse>(`/handshakes/${handshakeId}/confirm`, { body: { txSignature: signature } }),
    wait,
  )

async function lookupMemo(
  devnet: SolanaClient,
  address: Parameters<SolanaClient['rpc']['getSignaturesForAddress']>[0],
  memo: string,
) {
  const infos = await devnet.rpc.getSignaturesForAddress(address, { limit: 10 }).send()
  return findMemoSignature(
    infos.filter((i) => !rejected.has(i.signature)).map((i) => ({ err: i.err, memo: i.memo, signature: i.signature })),
    memo,
  )
}

/**
 * The handshake of one accepted wave, kept in `['handshake', waveId]`. It always signs and looks up on devnet
 * (`APP_CLUSTER`), never on a cluster the user picks. `start` asks for the memo, looks on devnet for a transaction that
 * already carries it, signs one with the signed-in wallet account only when there is none, and confirms the
 * signature; after a restart the stored handshake is confirmed again without signing. The socket turns `waiting` into
 * `complete`. A wallet that times out or fails to submit is looked up again a few times; until that send's blockhash
 * expires the memo is never signed again. A confirm that failed for a reason the next try can fix keeps the
 * signature, so it is not signed twice. Only one run per wave, across every screen showing it.
 */
export function useHandshake(waveId: string) {
  const client = useQueryClient()
  const { authFetch, session } = useSession()
  const address = session?.address
  const wallet = useWallet()
  const key = handshakeKey(waveId)
  const authFetchRef = useRef(authFetch)
  useEffect(() => {
    authFetchRef.current = authFetch
  }, [authFetch])
  const running = useIsMutating({ mutationKey: key }) > 0
  const { data } = useQuery<HandshakeData | null>({
    enabled: false,
    initialData: () => readHandshake(address, waveId) ?? null,
    queryFn: () => Promise.resolve(null),
    queryKey: key,
  })

  const signMemo = async (memo: string): Promise<string> => {
    const account = wallet.account
    if (!account) throw new Error('No wallet account.')
    const devnet = createSolanaClient(APP_CLUSTER)
    const check = async () => {
      const lastValidBlockHeight = pendingSends.get(memo)
      const blockHeight = lastValidBlockHeight === undefined ? undefined : await devnet.rpc.getBlockHeight().send()
      const found = await lookupMemo(devnet, account.address, memo)
      const step = memoStep({ blockHeight, found: found !== null, lastValidBlockHeight })
      if (step !== 'wait') pendingSends.delete(memo)
      return { found, step }
    }
    const before = await check()
    if (before.found) return before.found
    if (before.step === 'wait') throw new Error(STILL_CHECKING)
    let lastValidBlockHeight: bigint | undefined
    try {
      return await executeWalletSignAndSendTransaction({
        account,
        client: devnet,
        getTransactionSigner: wallet.getTransactionSigner,
        onSign: (height) => {
          lastValidBlockHeight = height
        },
        text: memo,
      })
    } catch (error) {
      if (!mayHaveSent(error) || lastValidBlockHeight === undefined) throw error
      pendingSends.set(memo, lastValidBlockHeight)
      for (let i = 0; i < LOOKUP_POLLS; i++) {
        await wait(LOOKUP_GAP_MS)
        const { found, step } = await check()
        if (found) return found
        if (step === 'sign') throw error
      }
      // Nothing landed and the wallet was closed or declined: the person cancelled, so say that (the memo stays guarded).
      throw endedByUser(error) ? new Error(SIGNING_CANCELLED) : new Error(STILL_CHECKING)
    }
  }

  const start = useMutation<void, Error>({
    mutationFn: async () => {
      let current = client.getQueryData<HandshakeData | null>(key) ?? null
      if (current?.status) return
      try {
        if (!current) {
          const { handshakeId, memo } = await authFetch<HandshakeResponse>('/handshakes', { body: { waveId } })
          const signature = await signMemo(memo)
          current = { handshakeId, signature, status: null }
          client.setQueryData<HandshakeData>(key, current)
        }
        const { handshakeId, signature } = current
        const status = await confirmSignature(authFetch, handshakeId, signature)
        client.setQueryData<HandshakeData | null>(key, (prev) => keepComplete(prev, { handshakeId, signature, status }))
      } catch (error) {
        if (error instanceof ApiError && DROP_SIGNATURE_CODES.includes(error.code) && current) {
          rejected.add(current.signature)
          client.setQueryData<HandshakeData | null>(key, null)
        }
        throw error
      }
    },
    mutationKey: key,
  })

  useEffect(() => {
    if (address && data !== undefined) saveHandshake(address, waveId, data)
  }, [address, waveId, data])

  useEffect(() => {
    const stored = readHandshake(address, waveId)
    const mark = `${address}:${waveId}`
    if (!stored || stored.status === 'complete' || refreshed.has(mark)) return
    refreshed.add(mark)
    const { handshakeId, signature } = stored
    const refreshKey = handshakeKey(waveId)
    let live = true
    let retryLater = false
    confirmSignature(authFetchRef.current, handshakeId, signature)
      .then((status) => {
        if (live)
          client.setQueryData<HandshakeData | null>(refreshKey, (prev) =>
            keepComplete(prev, { handshakeId, signature, status }),
          )
      })
      .catch((error: unknown) => {
        retryLater = isTransientError(error)
        if (!live) return
        if (error instanceof ApiError && DROP_SIGNATURE_CODES.includes(error.code)) {
          rejected.add(signature)
          client.setQueryData<HandshakeData | null>(refreshKey, null)
        }
      })
      .finally(() => {
        if (retryLater || !live) refreshed.delete(mark)
      })
    return () => {
      live = false
    }
  }, [address, waveId, client])

  const status = data?.status ?? null
  const handshakeId = data?.handshakeId
  useEffect(() => {
    if (status === 'complete' && handshakeId && !buzzed.has(handshakeId)) {
      buzzed.add(handshakeId)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    }
  }, [status, handshakeId])

  return {
    error: start.isError ? handshakeErrorMessage(start.error) : null,
    running,
    signature: data?.signature ?? null,
    start: () => start.mutate(),
    status,
  }
}
