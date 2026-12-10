import { createHash } from 'node:crypto'

export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'

export type MemoCheck = (signature: string, memo: string, signer: string) => Promise<MemoResult>
export type MemoResult = 'ok' | 'not_found' | 'failed' | 'wrong_memo' | 'wrong_signer' | 'rpc_error'

type Options = {
  rpcUrl: string
  fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
}
/** The `getTransaction` answer as devnet gives it (jsonParsed). `judge` trusts this shape; any other throws. */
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

/**
 * The handshake memo: `lt1:` and the hex SHA-256 of `roomId|keyA|keyB|salt`, with the two keys sorted. Without the
 * salt, a reader of the chain cannot tell the room or the time and place of the meeting. Limit: both people sign the
 * same memo, so a reader can see that their two wallets share one handshake.
 */
export function handshakeMemo(roomId: string, a: string, b: string, salt: string): string {
  const [first, second] = [a, b].sort()
  return `lt1:${createHash('sha256').update(`${roomId}|${first}|${second}|${salt}`).digest('hex')}`
}

/**
 * Whether one `getTransaction` answer counts: a top-level instruction of the memo program with exactly `memo`, a
 * signature of `signer`, and no error. An answer with no status or with a shape other than the one devnet gives
 * throws here, and the caller makes it `rpc_error`.
 */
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

/** The JSON-RPC `error.message`, cut short, or `-` when the body has none. */
const rpcMessage = (body: unknown) => {
  const message = (body as { error?: { message?: unknown } } | null)?.error?.message
  return typeof message === 'string' ? message.slice(0, 120) : '-'
}

/**
 * Reads one devnet transaction (`getTransaction`, jsonParsed, confirmed) and says whether it counts for a handshake
 * (see `judge`). A missing transaction is `not_found`, so the app can try again once it lands. A failed, slow (5 s)
 * or strange RPC answer is `rpc_error`; the check never throws. An `rpc_error` logs the HTTP status and the RPC's own
 * error message, never the URL, which can hold a key.
 */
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
      if (result === 'rpc_error') console.error(`memo check: devnet RPC ${response.status} ${rpcMessage(body)}`)
      return result
    } catch (error) {
      console.error(`memo check: devnet RPC ${error instanceof Error ? error.name : 'failed'}`)
      return 'rpc_error'
    }
  }
}
