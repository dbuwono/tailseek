/** Milliseconds to wait before each retry of a confirm that answered `tx_not_found`. */
export const CONFIRM_RETRY_MS = [2000, 4000, 8000]

export const NOT_ON_DEVNET = 'The transaction is not on devnet yet. Try again in a minute.'

export const WALLET_TIMED_OUT = 'Wallet timed out. Try again.'
export const WALLET_NOT_SENT = 'Wallet did not send it. Try again.'

const NOT_SIGNED = -3
const AUTHORIZATION_FAILED = -1
const NOT_SUBMITTED = -4

/*
 * Rejection codes of the Android MWA module (SolanaMobileWalletAdapterModule.kt). It passes these sentences as the
 * promise `code`, so they arrive in `error.code`, not only in the message.
 */
const ANSWER_TIMEOUT = 'Timed out waiting for response'
const ASSOCIATION_TIMEOUT = 'Timed out waiting for local association to be ready'
const END_SESSION_FAILED = 'Failed to end session'

/** Failures that can come after the wallet already sent the transaction. */
const MAY_HAVE_SENT: unknown[] = [ANSWER_TIMEOUT, END_SESSION_FAILED, 'ERROR_SESSION_CLOSED', NOT_SUBMITTED]
const TIMED_OUT: unknown[] = [ANSWER_TIMEOUT, ASSOCIATION_TIMEOUT, 'ERROR_SESSION_TIMEOUT']

/** Codes after which the cached signature is useless: the next tap signs a fresh transaction. */
export const DROP_SIGNATURE_CODES = ['wrong_signer', 'tx_used', 'bad_request']

/** A failed refresh worth trying again on a later mount: the network or devnet did not answer. */
export const isTransientError = (error: unknown): boolean => {
  const { code } = (error ?? {}) as { code?: unknown }
  return code === 'network' || code === 'upstream_error'
}

/** The wallet timed out, dropped the session or failed to submit: the transaction may still be on devnet. */
export function mayHaveSent(error: unknown): boolean {
  return MAY_HAVE_SENT.includes((error as { code?: unknown } | null)?.code)
}

/** What to tell the user when the handshake fails; matches on `code` and the fee message so it needs no wallet imports. */
export function handshakeErrorMessage(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown }
  if (message === NOT_ON_DEVNET) return NOT_ON_DEVNET
  if (typeof message === 'string' && message.startsWith('Not enough SOL')) {
    return 'Your wallet needs devnet SOL.'
  }
  if (code === NOT_SIGNED || code === AUTHORIZATION_FAILED || code === 'ERROR_ASSOCIATION_CANCELLED')
    return 'Signing cancelled.'
  if (code === 'wrong_signer') return 'Sign with your sign-in wallet.'
  if (code === 'tx_used') return 'That transaction was already used.'
  if (code === 'upstream_error') return 'Devnet did not answer. Try again.'
  if (TIMED_OUT.includes(code)) return WALLET_TIMED_OUT
  if (MAY_HAVE_SENT.includes(code)) return WALLET_NOT_SENT
  return 'Handshake failed. Try again.'
}
