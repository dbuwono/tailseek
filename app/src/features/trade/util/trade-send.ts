import { endedByUser, mayHaveSent } from '../../rooms/util/handshake-error.ts'

/** A quote older than this is asked again before the wallet opens, so nobody approves a stale estimate. */
export const QUOTE_MAX_AGE_MS = 20_000

/** `check` may have sent, even a decline or a closed session, so the swap is held until it lands or expires. */
export type TradeFailure = 'cancelled' | 'not_sent' | 'expired' | 'check'

const EXPIRED = /blockhash not found|block height exceeded|transaction expired/i

function text(error: unknown): string {
  const message = (error as { message?: unknown } | null | undefined)?.message
  return typeof message === 'string' ? message : ''
}

export function tradeFailure(error: unknown): TradeFailure {
  if (EXPIRED.test(text(error))) return 'expired'
  if (!mayHaveSent(error)) return endedByUser(error) ? 'cancelled' : 'not_sent'
  return 'check'
}

export type HeldSwap = { before: bigint; lastValidBlockHeight: bigint }

// The balance comes from the server's RPC, which can trail the phone's by a few blocks.
const TRAIL_BLOCKS = 30n

/** Wait for expiry before releasing the swap so the user cannot accidentally buy twice. */
export function heldStep(swap: HeldSwap, blockHeight: bigint, amount: bigint): 'landed' | 'wait' | 'gone' {
  if (amount !== swap.before) return 'landed'
  return blockHeight > swap.lastValidBlockHeight + TRAIL_BLOCKS ? 'gone' : 'wait'
}

export type SignatureState = { err: unknown; confirmationStatus: string | null } | null

/** Read block height first so a signature still missing after expiry cannot be confused with a pending send. */
export async function confirmSent({
  blockHeight,
  gapMs = 2_000,
  lastValidBlockHeight,
  status,
  wait,
}: {
  blockHeight: () => Promise<bigint>
  gapMs?: number
  lastValidBlockHeight: bigint
  status: () => Promise<SignatureState>
  wait: (ms: number) => Promise<unknown>
}): Promise<'confirmed' | 'failed' | 'expired'> {
  for (;;) {
    const height = await blockHeight()
    const state = await status()
    if (state?.err) return 'failed'
    if (state?.confirmationStatus === 'confirmed' || state?.confirmationStatus === 'finalized') return 'confirmed'
    if (!state && height > lastValidBlockHeight) return 'expired'
    await wait(gapMs)
  }
}
