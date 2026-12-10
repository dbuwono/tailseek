import assert from 'node:assert/strict'
import test, { mock } from 'node:test'

import { API_TIMEOUT_MS, ApiError, apiFetch, errorCode, resolveApiUrl } from './api-fetch.ts'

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

test('an error body of another shape falls back to internal', async () => {
  stubFetch(() => Response.json({ error: 7, message: ['x'] }, { status: 500 }))
  await assert.rejects(apiFetch('/me'), { code: 'internal', message: 'The server answered 500.' })
  stubFetch(() => Response.json(null, { status: 500 }))
  await assert.rejects(apiFetch('/me'), { code: 'internal' })
})

test('errorCode reads a string code off anything', () => {
  assert.equal(errorCode(new ApiError('network', 'x')), 'network')
  assert.equal(errorCode(Object.assign(new Error('x'), { code: 'forbidden' })), 'forbidden')
  assert.equal(errorCode(new Error('x')), undefined)
  assert.equal(errorCode({ code: 4 }), undefined)
  assert.equal(errorCode(null), undefined)
})

test('the API URL: dev falls back to the emulator host, a release needs https', () => {
  assert.equal(resolveApiUrl(undefined, true), 'http://10.0.2.2:8787')
  assert.equal(resolveApiUrl('http://x.test', true), 'http://x.test')
  assert.equal(resolveApiUrl('https://api.test', false), 'https://api.test')
  assert.equal(resolveApiUrl('', true), 'http://10.0.2.2:8787')
  assert.throws(() => resolveApiUrl(undefined, false), /not set/)
  assert.throws(() => resolveApiUrl('http://api.test', false), /https/)
})

test('a request that never answers is dropped as a network error after the timeout', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    stubFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
    )
    const pending = apiFetch('/rooms/public')
    mock.timers.tick(API_TIMEOUT_MS)
    await assert.rejects(pending, { code: 'network' })
  } finally {
    mock.timers.reset()
  }
})

test('a 429 carries the seconds to wait', async () => {
  stubFetch(() =>
    Response.json({ error: 'rate_limited', message: 'Try again in 42 s.', retryAfter: 42 }, { status: 429 }),
  )
  await assert.rejects(apiFetch('/me/holdings/refresh', { method: 'POST' }), (e) => {
    assert.ok(e instanceof ApiError)
    assert.equal(e.code, 'rate_limited')
    assert.equal(e.retryAfter, 42)
    return true
  })
})
