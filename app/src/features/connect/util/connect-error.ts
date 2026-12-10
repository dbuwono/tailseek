import { errorCode } from '../../auth/data-access/api-fetch.ts'
import { isWalletCanceled } from '../../auth/util/sign-in-error.ts'

/** What a failed connect shows: one of three fixed lines, never the wallet's own text. */
export function describeConnectError(error: unknown): { text: string; title: string; tone: 'danger' | 'info' } {
  if (isWalletCanceled(error)) return { text: 'Connect cancelled.', title: 'Wallet', tone: 'info' }
  const code = errorCode(error)
  if (code === 'no-wallet-found' || code === 'ERROR_WALLET_NOT_FOUND')
    return { text: 'Install a Solana wallet first.', title: 'No wallet', tone: 'danger' }
  return { text: "Wallet didn't answer. Try again.", title: "Can't connect", tone: 'danger' }
}
