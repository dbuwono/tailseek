import { endedByUser, mayHaveSent } from '../../rooms/util/handshake-error.ts'

/** A quote older than this is asked again before the wallet opens, so nobody approves a stale estimate. */
export const QUOTE_MAX_AGE_MS = 20_000

/**
 * What a failed sign-and-send means for the trade: `cancelled` and `not_sent` prove nothing left the wallet, `expired`
 * is a blockhash that can no longer land, and `check` may have sent, so the balance is watched before anything else.
 * `cancelled_maybe` is a person who closed or declined the wallet with a code that can also come after the send.
 */
export type TradeFailure = 'cancelled' | 'cancelled_maybe' | 'not_sent' | 'expired' | 'check'

const EXPIRED = /blockhash not found|block height exceeded|transaction expired/i

function text(error: unknown): string {
  const message = (error as { message?: unknown } | null | undefined)?.message
  return typeof message === 'string' ? message : ''
}

/** Sorts a wallet error by what it proves about the send; the codes are the handshake's (`handshake-error.ts`). */
export function tradeFailure(error: unknown): TradeFailure {
  if (EXPIRED.test(text(error))) return 'expired'
  if (!mayHaveSent(error)) return endedByUser(error) ? 'cancelled' : 'not_sent'
  return endedByUser(error) ? 'cancelled_maybe' : 'check'
}

export type SignatureState = { err: unknown; confirmationStatus: string | null } | null

/**
 * Polls a sent signature until it is confirmed, failed onchain, or expired: the block height is read before the
 * status, so a status still missing once the height passed `lastValidBlockHeight` can never land. RPC errors throw.
 */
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
