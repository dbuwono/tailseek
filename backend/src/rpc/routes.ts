import { Hono } from 'hono'

import type { Deps } from '../app'
import { fail, readJson } from '../http'

/** Answers one JSON-RPC request body from the server's own RPC. */
export type RpcRelay = (body: string) => Promise<Response>

/** The reads the app makes. Wallets send transactions themselves, so nothing here can move funds. */
const METHODS = new Set([
  'getBalance',
  'getBlockHeight',
  'getFeeForMessage',
  'getLatestBlockhash',
  'getSignatureStatuses',
  'getSignaturesForAddress',
  'getSlot',
])

const TIMEOUT_MS = 10_000

/** Keep the RPC URL out of failures because it can contain a credential. */
export function createRpcRelay({
  rpcUrl,
  fetch = globalThis.fetch,
}: {
  rpcUrl: string
  fetch?: typeof globalThis.fetch
}): RpcRelay {
  return (body) =>
    fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
}

/** The app reads the chain through here so the keyed RPC URL stays on the server, not in the APK. */
export function rpcRoutes({ rpc }: Deps) {
  const app = new Hono()
  app.post('/rpc', async (c) => {
    const request = await readJson(c)
    const { id, method, params = [] } = request ?? {}
    if (typeof method !== 'string' || !METHODS.has(method))
      return fail(c, 400, 'bad_request', 'Only the app’s chain reads go through /rpc.')
    if (!Array.isArray(params) || (typeof id !== 'number' && typeof id !== 'string'))
      return fail(c, 400, 'bad_request', 'Send one JSON-RPC request with an id and a params array.')
    try {
      const upstream = await rpc(JSON.stringify({ jsonrpc: '2.0', id, method, params }))
      if (!upstream.ok) {
        console.error(`rpc relay: ${method} ${upstream.status}`)
        return fail(c, 502, 'upstream_error', 'The Solana RPC did not answer. Try again.')
      }
      return c.body(await upstream.text(), 200, { 'content-type': 'application/json' })
    } catch (error) {
      console.error(`rpc relay: ${method} ${error instanceof Error ? error.name : 'failed'}`)
      return fail(c, 502, 'upstream_error', 'The Solana RPC did not answer. Try again.')
    }
  })
  return app
}
