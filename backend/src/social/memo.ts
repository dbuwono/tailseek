import { createHash } from 'node:crypto'

export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'

export type MemoCheck = (signature: string, memo: string, signer: string) => Promise<MemoResult>
export type MemoResult = 'ok' | 'not_found' | 'failed' | 'wrong_memo' | 'wrong_signer' | 'rpc_error'

type Options = {
  rpcUrl: string
  fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
}
type Answer = {
  result: {
    meta: { err: unknown } | null
    transaction: {
      message: {
        accountKeys: { pubkey: unknown; signer: unknown }[]
        instructions: { programId: unknown; parsed: unknown }[]
      }
    }
  } | null
}

const TIMEOUT_MS = 5_000

/** Salt the shared memo so an on-chain observer cannot infer the room or meeting details. */
export function handshakeMemo(roomId: string, a: string, b: string, salt: string): string {
  const [first, second] = [a, b].sort()
  return `lt1:${createHash('sha256').update(`${roomId}|${first}|${second}|${salt}`).digest('hex')}`
}

/** Require a successful transaction with this memo and signer so an unrelated signature cannot count. */
function judge(body: unknown, memo: string, signer: string): MemoResult {
  const tx = (body as Answer | null)?.result
  if (tx === undefined) return 'rpc_error'
  if (tx === null) return 'not_found'
  const err = tx.meta?.err
  if (err === undefined) return 'rpc_error'
  if (err !== null) return 'failed'
  const { instructions, accountKeys } = tx.transaction.message
  if (!instructions.some((ix) => ix.programId === MEMO_PROGRAM && ix.parsed === memo)) return 'wrong_memo'
  return accountKeys.some((key) => key.pubkey === signer && key.signer === true) ? 'ok' : 'wrong_signer'
}

const rpcMessage = (body: unknown) => {
  const message = (body as { error?: { message?: unknown } } | null)?.error?.message
  return typeof message === 'string' ? message.slice(0, 120) : '-'
}

/** Keep the RPC URL out of failures because it can contain a credential. */
export function createMemoCheck({ rpcUrl, fetch = globalThis.fetch }: Options): MemoCheck {
  return async (signature, memo, signer) => {
    try {
      const response = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getTransaction',
          params: [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      const body: unknown = await response.json().catch(() => null)
      const result = response.ok ? judge(body, memo, signer) : 'rpc_error'
      if (result === 'rpc_error') console.error(`memo check: RPC ${response.status} ${rpcMessage(body)}`)
      return result
    } catch (error) {
      console.error(`memo check: RPC ${error instanceof Error ? error.name : 'failed'}`)
      return 'rpc_error'
    }
  }
}
