import { errorCode } from '../../auth/data-access/api-fetch.ts'

export const CONFIRM_RETRY_MS = [2000, 4000, 8000]

export const NOT_ONCHAIN = 'The transaction is not onchain yet. Try again in a minute.'

export const WALLET_TIMED_OUT = 'Wallet timed out. Try again.'
export const WALLET_NOT_SENT = 'Wallet did not send it. Try again.'
export const SIGNING_CANCELLED = 'Signing cancelled.'
export const STILL_CHECKING = 'Still checking. Try again in a minute.'

const NOT_SIGNED = -3
const AUTHORIZATION_FAILED = -1
const NOT_SUBMITTED = -4
const INVALID_PAYLOADS = -2
const TOO_MANY_PAYLOADS = -5

/* Android MWA uses rejection sentences as error codes, so inspect the code itself. */
const ANSWER_TIMEOUT = 'Timed out waiting for response'
const ASSOCIATION_TIMEOUT = 'Timed out waiting for local association to be ready'
const ASSOCIATION_CANCELLED = 'Session not established: Local association cancelled by user'
const END_SESSION_FAILED = 'Failed to end session'

/* Exclude declines and cancellations because either can arrive after a transaction was sent. */
const SEEKER_NOT_SENT = [
  'no-wallet-found',
  'association-failed',
  'authorization-declined',
  'not-configured',
  'no-activity',
  'invalid-argument',
]

const NOT_SENT: unknown[] = [
  AUTHORIZATION_FAILED,
  INVALID_PAYLOADS,
  NOT_SIGNED,
  TOO_MANY_PAYLOADS,
  ASSOCIATION_CANCELLED,
  ASSOCIATION_TIMEOUT,
  'ERROR_WALLET_NOT_FOUND',
  ...SEEKER_NOT_SENT,
]
/** A timeout while closing the wallet session can occur after submission. */
const TIMED_OUT: unknown[] = [
  ANSWER_TIMEOUT,
  ASSOCIATION_TIMEOUT,
  END_SESSION_FAILED,
  'association-failed',
  'session-closed',
]
const CANCELLED: unknown[] = [
  NOT_SIGNED,
  AUTHORIZATION_FAILED,
  ASSOCIATION_CANCELLED,
  'authorization-declined',
  'request-declined',
  'cancelled',
]

export const endedByUser = (error: unknown): boolean => {
  const code = walletCode(error)
  return CANCELLED.includes(code) || code === 'session-closed'
}

export const DROP_SIGNATURE_CODES = ['wrong_signer', 'tx_used', 'bad_request']

/** The wallet module rejects with numeric codes (`-3`) as well as sentences; `errorCode` reads only strings. */
function walletCode(error: unknown): number | string | undefined {
  const code = (error as { code?: unknown } | null | undefined)?.code
  return typeof code === 'number' ? code : errorCode(error)
}

export const isTransientError = (error: unknown): boolean => {
  const code = errorCode(error)
  return code === 'network' || code === 'upstream_error'
}

/** Look up unknown wallet failures because the transaction may already be on-chain. */
export function mayHaveSent(error: unknown): boolean {
  return !NOT_SENT.includes(walletCode(error))
}

export type MemoStep = 'found' | 'sign' | 'wait'

/** Read block height before looking up the memo so an expired send cannot be missed and signed twice. */
export function memoStep({
  blockHeight,
  found,
  lastValidBlockHeight,
}: {
  blockHeight?: bigint
  found: boolean
  lastValidBlockHeight?: bigint
}): MemoStep {
  if (found) return 'found'
  if (lastValidBlockHeight !== undefined && (blockHeight === undefined || blockHeight <= lastValidBlockHeight))
    return 'wait'
  return 'sign'
}

export function handshakeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : undefined
  if (message === NOT_ONCHAIN || message === STILL_CHECKING || message === SIGNING_CANCELLED) return message
  const code = walletCode(error)
  if (code === 'insufficient_sol') return 'Your wallet needs a little SOL for the fee.'
  if (CANCELLED.includes(code)) return SIGNING_CANCELLED
  if (code === 'wrong_signer') return 'Sign with your sign-in wallet.'
  if (code === 'tx_used') return 'That transaction was already used.'
  if (code === 'upstream_error') return 'Solana did not answer. Try again.'
  if (TIMED_OUT.includes(code)) return WALLET_TIMED_OUT
  if (code === NOT_SUBMITTED) return WALLET_NOT_SENT
  return 'Handshake failed. Try again.'
}
