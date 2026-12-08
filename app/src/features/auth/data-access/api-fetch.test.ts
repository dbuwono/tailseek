import assert from 'node:assert/strict'
import test from 'node:test'

import { ApiError, apiFetch } from './api-fetch.ts'

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return handler(url, init)
  }) as typeof fetch
  return calls
}

test('a body is sent as a JSON POST with the bearer token', async () => {
  const calls = stubFetch(() => Response.json({ ok: true }))
  assert.deepEqual(await apiFetch('/auth/nonce', { body: { address: 'a' }, token: 't' }), { ok: true })
  const { init, url } = calls[0]
  assert.match(url, /\/auth\/nonce$/)
  assert.equal(init.method, 'POST')
  assert.equal(init.body, '{"address":"a"}')
  assert.deepEqual(init.headers, { authorization: 'Bearer t', 'content-type': 'application/json' })
})

test('no body means a GET without a content type', async () => {
  const calls = stubFetch(() => Response.json({}))
  await apiFetch('/me')
  assert.equal(calls[0].init.method, 'GET')
  assert.deepEqual(calls[0].init.headers, {})
})

test('an error response throws ApiError with the server code and message', async () => {
  stubFetch(() => Response.json({ error: 'nonce_expired', message: 'Too old.' }, { status: 401 }))
  await assert.rejects(apiFetch('/auth/verify', { body: {} }), (e) => {
    assert.ok(e instanceof ApiError)
    assert.equal(e.code, 'nonce_expired')
    assert.equal(e.message, 'Too old.')
    return true
  })
})

test('a response without a JSON body still throws a readable error', async () => {
  stubFetch(() => new Response('bad gateway', { status: 502 }))
  await assert.rejects(apiFetch('/me'), { code: 'internal', message: 'The server answered 502.' })
})

test('an unreachable server throws the network code', async () => {
  stubFetch(() => {
    throw new TypeError('Network request failed')
  })
  await assert.rejects(apiFetch('/me'), { code: 'network' })
})
