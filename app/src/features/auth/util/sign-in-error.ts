import { errorCode } from '../data-access/api-fetch.ts'

/** The wallet answered with another account than the one that asked to sign in. */
export class WrongAccountError extends Error {
  constructor() {
    super('The wallet signed with another account.')
  }
}

const OFFLINE = "Can't reach the server. Check your connection."
const GENERIC = 'Something went wrong. Try again.'

/** A short line for a failed read or save: offline, or generic. Never the error's own text. */
export function errorLine(error: unknown): string {
  return errorCode(error) === 'network' ? OFFLINE : GENERIC
}

function errorMessage(error: unknown): string {
  if (error !== null && typeof error === 'object' && 'message' in error) return String(error.message)
  return typeof error === 'string' ? error : ''
}

/** Seeker Connect codes for a wallet that declined, or a user who cancelled. */
const SEEKER_DECLINED = ['authorization-declined', 'request-declined', 'cancelled']

/** The user closed the wallet instead of answering (Mobile Wallet Adapter and Seeker Connect cancel and decline errors). */
export function isWalletCanceled(error: unknown): boolean {
  const code = errorCode(error)
  const message = errorMessage(error)
  return (
    SEEKER_DECLINED.includes(code ?? '') ||
    code === 'ERROR_ASSOCIATION_CANCELLED' ||
    code === 'Session not established: Local association cancelled by user' ||
    message.includes('CancellationException') ||
    message.includes('Local association cancelled by user') ||
    message.includes('authorization request failed')
  )
}

/** What a failed sign-in shows: fixed lines picked by cause, never the error's own text. */
export function describeSignInError(error: unknown): { text: string; title: string } {
  if (isWalletCanceled(error)) return { text: 'Sign when you are ready.', title: 'You closed the wallet' }
  if (error instanceof WrongAccountError)
    return { text: 'Wallet switched account. Switch back to sign in.', title: 'Another account signed' }
  switch (errorCode(error)) {
    case 'network':
      return { text: OFFLINE, title: 'Offline' }
    case 'nonce_expired':
    case 'nonce_used':
      return { text: 'That took a while. Sign again.', title: 'Request timed out' }
    case 'bad_signature':
      return { text: "Signature didn't match. Sign again.", title: "Can't verify" }
    default:
      return { text: GENERIC, title: "Can't sign in" }
  }
}
