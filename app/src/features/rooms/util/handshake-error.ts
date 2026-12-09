/** Milliseconds to wait before each retry of a confirm that answered `tx_not_found`. */
export const CONFIRM_RETRY_MS = [2000, 4000, 8000]

export const NOT_ON_DEVNET = 'The transaction is not on devnet yet. Try again in a minute.'

const NOT_SIGNED = -3
const AUTHORIZATION_FAILED = -1

/** Codes after which the cached signature is useless: the next tap signs a fresh transaction. */
export const DROP_SIGNATURE_CODES = ['wrong_signer', 'tx_used', 'bad_request']

/** A failed refresh worth trying again on a later mount: the network or devnet did not answer. */
export const isTransientError = (error: unknown): boolean => {
  const { code } = (error ?? {}) as { code?: unknown }
  return code === 'network' || code === 'upstream_error'
}

/** The wallet session dropped, which can happen after the wallet already sent the transaction. */
export function isSessionClosed(error: unknown): boolean {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown }
  return name === 'SolanaMobileWalletAdapterError' && code === 'ERROR_SESSION_CLOSED'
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
  return 'Handshake failed. Try again.'
}
