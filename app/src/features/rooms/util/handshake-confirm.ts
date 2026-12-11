import type { ConfirmHandshakeResponse, HandshakeStatus } from '@tailseek/sdk'

import { errorCode } from '../../auth/data-access/api-fetch.ts'
import { CONFIRM_RETRY_MS, NOT_ONCHAIN } from './handshake-error.ts'

export type HandshakeData = { handshakeId: string; signature: string; status: HandshakeStatus | null }

/** The status that stays: a finished handshake is never taken back to waiting by a late answer. */
export function keepComplete(prev: HandshakeData | null | undefined, next: HandshakeData): HandshakeData {
  return prev?.status === 'complete' ? prev : next
}

export async function confirmWithRetry(
  post: () => Promise<ConfirmHandshakeResponse>,
  wait: (ms: number) => Promise<unknown>,
): Promise<HandshakeStatus> {
  const attempt = async () => {
    try {
      return (await post()).status
    } catch (error) {
      if (errorCode(error) === 'tx_not_found') return null
      throw error
    }
  }
  for (const delay of CONFIRM_RETRY_MS) {
    const status = await attempt()
    if (status) return status
    await wait(delay)
  }
  const status = await attempt()
  if (status) return status
  throw Object.assign(new Error(NOT_ONCHAIN), { code: 'tx_not_found' })
}
