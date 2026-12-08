/** Milliseconds to wait before each retry of a confirm that answered `tx_not_found`. */
export const CONFIRM_RETRY_MS = [2000, 4000, 8000]

export const NOT_ON_DEVNET = 'The transaction is not on devnet yet. Try again in a minute.'

const NOT_SIGNED = -3

/** What to tell the user when the handshake fails; matches on `code` and the fee message so it needs no wallet imports. */
export function handshakeErrorMessage(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown }
  if (message === NOT_ON_DEVNET) return NOT_ON_DEVNET
  if (typeof message === 'string' && message.startsWith('Not enough SOL')) {
    return 'Your wallet needs a little devnet SOL for the fee.'
  }
  if (code === NOT_SIGNED || code === 'ERROR_ASSOCIATION_CANCELLED') return 'Signing cancelled.'
  if (code === 'wrong_signer') return 'Sign with the wallet you signed in with.'
  if (code === 'tx_used') return 'That transaction was already used.'
  if (code === 'upstream_error') return 'Devnet did not answer. Try again.'
  return 'Handshake failed. Try again.'
}
