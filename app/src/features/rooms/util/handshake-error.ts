import { errorCode } from '../../auth/data-access/api-fetch.ts'

/** Milliseconds to wait before each retry of a confirm that answered `tx_not_found`. */
export const CONFIRM_RETRY_MS = [2000, 4000, 8000]

export const NOT_ON_DEVNET = 'The transaction is not on devnet yet. Try again in a minute.'

export const WALLET_TIMED_OUT = 'Wallet timed out. Try again.'
export const WALLET_NOT_SENT = 'Wallet did not send it. Try again.'
export const SIGNING_CANCELLED = 'Signing cancelled.'
export const STILL_CHECKING = 'Still checking. Try again in a minute.'

const NOT_SIGNED = -3
const AUTHORIZATION_FAILED = -1
const NOT_SUBMITTED = -4
const INVALID_PAYLOADS = -2
const TOO_MANY_PAYLOADS = -5

/*
 * Rejection codes of the Android MWA module (SolanaMobileWalletAdapterModule.kt). It passes these sentences as the
 * promise `code`, so they arrive in `error.code`, not only in the message.
 */
const ANSWER_TIMEOUT = 'Timed out waiting for response'
const ASSOCIATION_TIMEOUT = 'Timed out waiting for local association to be ready'
const ASSOCIATION_CANCELLED = 'Session not established: Local association cancelled by user'
const END_SESSION_FAILED = 'Failed to end session'

/*
 * Seeker Connect codes (SeekerConnectError.code) that are thrown before the sign-and-send request reaches the wallet:
 * no wallet, no association, authorization refused in the same session, no native module or activity, a bad argument.
 * `request-declined` is left out because the SDK folds MWA NOT_SUBMITTED (-4) into it, and `cancelled` because a
 * user cancel or a disconnect can land after the wallet sent.
 */
const SEEKER_NOT_SENT = [
  'no-wallet-found',
  'association-failed',
  'authorization-declined',
  'not-configured',
  'no-activity',
  'invalid-argument',
]

/** Wallet failures that prove nothing was sent: refused, unsigned, bad payloads, or no session at all. */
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
/** The wallet or the session close did not answer in time; a failed close comes after the send, so it never says "did not send". */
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

/**
 * Whether the wallet ended the request the way a user does (cancel, decline, closing the wallet): when the lookup
 * then finds no transaction, the person backed out and nothing is "still checking".
 */
export const endedByUser = (error: unknown): boolean => {
  const code = walletCode(error)
  return CANCELLED.includes(code) || code === 'session-closed'
}

/** Codes after which the cached signature is useless: the next tap signs a fresh transaction. */
export const DROP_SIGNATURE_CODES = ['wrong_signer', 'tx_used', 'bad_request']

/** The wallet module rejects with numeric codes (`-3`) as well as sentences; `errorCode` reads only strings. */
function walletCode(error: unknown): number | string | undefined {
  const code = (error as { code?: unknown } | null | undefined)?.code
  return typeof code === 'number' ? code : errorCode(error)
}

/** A failed refresh worth trying again on a later mount: the network or devnet did not answer. */
export const isTransientError = (error: unknown): boolean => {
  const code = errorCode(error)
  return code === 'network' || code === 'upstream_error'
}

/**
 * Whether a failure once the transaction went to the wallet may still have sent it: anything but a definite
 * pre-send code, so an unspecified native error (`EUNSPECIFIED`) or a code not seen before is looked up too.
 */
export function mayHaveSent(error: unknown): boolean {
  return !NOT_SENT.includes(walletCode(error))
}

export type MemoStep = 'found' | 'sign' | 'wait'

/**
 * What to do with a memo whose earlier send may have landed: use the transaction found on devnet, wait while that
 * send's blockhash is still valid (`blockHeight` at most `lastValidBlockHeight`), or sign a new one. Read the block
 * height before looking the memo up, so a send that landed in time is already visible when the height has passed.
 */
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

/** What to tell the user when the handshake fails; matches on `code` only, so it needs no wallet imports. */
export function handshakeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : undefined
  if (message === NOT_ON_DEVNET || message === STILL_CHECKING || message === SIGNING_CANCELLED) return message
  const code = walletCode(error)
  if (code === 'insufficient_sol') return 'Your wallet needs devnet SOL.'
  if (CANCELLED.includes(code)) return SIGNING_CANCELLED
  if (code === 'wrong_signer') return 'Sign with your sign-in wallet.'
  if (code === 'tx_used') return 'That transaction was already used.'
  if (code === 'upstream_error') return 'Devnet did not answer. Try again.'
  if (TIMED_OUT.includes(code)) return WALLET_TIMED_OUT
  if (code === NOT_SUBMITTED) return WALLET_NOT_SENT
  return 'Handshake failed. Try again.'
}
