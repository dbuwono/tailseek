import { isWalletCanceled } from '../../auth/util/sign-in-error.ts'

/** What a failed connect shows: one of two fixed lines, never the wallet's own text. */
export function describeConnectError(error: unknown): { text: string; title: string; tone: 'danger' | 'info' } {
  if (isWalletCanceled(error)) return { text: 'Connect cancelled.', title: 'WALLET', tone: 'info' }
  return { text: "Wallet didn't answer. Try again.", title: "CAN'T CONNECT", tone: 'danger' }
}
