import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { makeDeps } from '../test-deps'
import { createRpcRelay, type RpcRelay } from './routes'

const post = (app: ReturnType<typeof createApp>, body: unknown) =>
  app.request('/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

function relayApp(rpc: RpcRelay) {
  return createApp(makeDeps({ now: () => 1_000_000, rpc }))
}

test('rpc: an allowed read is rebuilt and forwarded, and the answer comes back as is', async () => {
  const sent: string[] = []
  const app = relayApp(async (body) => {
    sent.push(body)
    return new Response('{"jsonrpc":"2.0","id":7,"result":{"value":5}}')
  })
  const res = await post(app, { jsonrpc: '2.0', id: 7, method: 'getBalance', params: ['addr'], extra: 'dropped' })
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ jsonrpc: '2.0', id: 7, result: { value: 5 } })
  expect(sent.map((body) => JSON.parse(body))).toEqual([
    { jsonrpc: '2.0', id: 7, method: 'getBalance', params: ['addr'] },
  ])
})

test('rpc: methods off the list, batches and bad shapes never reach the RPC', async () => {
  let calls = 0
  const app = relayApp(async () => {
    calls++
    return new Response('{}')
  })
  for (const body of [
    { jsonrpc: '2.0', id: 1, method: 'sendTransaction', params: ['tx'] },
    { jsonrpc: '2.0', id: 1, method: 'getProgramAccounts', params: [] },
    [{ jsonrpc: '2.0', id: 1, method: 'getSlot', params: [] }],
    { jsonrpc: '2.0', id: 1, method: 'getSlot', params: 'x' },
    { jsonrpc: '2.0', method: 'getSlot', params: [] },
  ]) {
    const res = await post(app, body)
    expect(res.status).toBe(400)
  }
  expect(calls).toBe(0)
})

test('rpc: an upstream failure is a 502 that does not name the RPC', async () => {
  for (const rpc of [
    async () => new Response('https://secret.example/?api-key=k', { status: 429 }),
    async () => {
      throw new Error('https://secret.example/?api-key=k')
    },
  ] satisfies RpcRelay[]) {
    const res = await post(relayApp(rpc), { jsonrpc: '2.0', id: 1, method: 'getSlot', params: [] })
    expect(res.status).toBe(502)
    const text = await res.text()
    expect(text).toContain('upstream_error')
    expect(text).not.toContain('secret')
  }
})

test('rpc: sixty reads a minute per caller, then 429', async () => {
  const app = relayApp(async () => new Response('{"jsonrpc":"2.0","id":1,"result":1}'))
  const statuses: number[] = []
  for (let i = 0; i < 61; i++)
    statuses.push((await post(app, { jsonrpc: '2.0', id: i, method: 'getSlot', params: [] })).status)
  expect(statuses.slice(0, 60).every((status) => status === 200)).toBe(true)
  expect(statuses[60]).toBe(429)
})

test('rpc relay: posts the body to the RPC URL', async () => {
  const seen: { url: string; body: unknown }[] = []
  const relay = createRpcRelay({
    rpcUrl: 'https://rpc.test/',
    fetch: (async (url: string, init: RequestInit) => {
      seen.push({ url, body: init.body })
      return new Response('{}')
    }) as unknown as typeof fetch,
  })
  await relay('{"a":1}')
  expect(seen).toEqual([{ url: 'https://rpc.test/', body: '{"a":1}' }])
})
