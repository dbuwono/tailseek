import { expect, test } from 'bun:test'

import { createApp } from './app'
import { createSession } from './auth/sessions'
import type { Sql, Tx, Write } from './db'
import { testDb } from './test-db'
import { makeDeps } from './test-deps'

const minute = 60_000
const makeApp = (now: () => number = () => 0) => createApp(makeDeps({ now }))

async function withSessions() {
  const app = makeApp()
  const { db } = testDb
  for (const id of ['p1', 'p2']) await db`insert into profiles (id, address, created_at) values (${id}, ${id}, 'now')`
  const tokens = [await createSession(db, 'p1', 0), await createSession(db, 'p1', 0), await createSession(db, 'p2', 0)]
  return { app, tokens }
}

const venue = (token: string) => ({ headers: { 'x-forwarded-for': '9.9.9.9', authorization: `Bearer ${token}` } })

const fromIp = (ip: string) => ({ headers: { 'x-forwarded-for': ip } })

test('health answers ok while the database answers', async () => {
  const response = await makeApp().request('/health')
  expect([response.status, await response.json()]).toEqual([200, { ok: true, database: 'up' }])
})

test('health answers 503 only when the server is stuck; a database that refuses gives 200 down', async () => {
  const deps = makeDeps({ now: () => 0 })
  const refusing = (() => Promise.reject(new Error('connection refused'))) as unknown as Sql
  const down = await createApp({ ...deps, db: refusing }).request('/health')
  expect([down.status, await down.json()]).toEqual([200, { ok: true, database: 'down' }])
  const stuckWrite: Write = Object.assign(<T>(run: (tx: Tx) => Promise<T>) => deps.write(run), { stuck: () => true })
  const stuck = await createApp({ ...deps, write: stuckWrite }).request('/health')
  expect([stuck.status, await stuck.json()]).toEqual([503, { ok: false, database: 'stuck' }])
})

test('the root is the download page, and the icon the wallet shows and the page images are served', async () => {
  const app = makeApp()
  const page = await app.request('/')
  expect(page.status).toBe(200)
  const html = await page.text()
  expect(html).toContain('<title>Tailseek</title>')
  expect(html).toContain('https://github.com/dbuwono/tailseek/releases/latest/download/tailseek.apk')
  expect(html).toContain('<meta property="og:image" content="https://tailseek.xyz/og.png" />')
  for (const [path, type] of [
    ['/icon.png', 'image/png'],
    ['/og.png', 'image/png'],
    ['/l/wave.jpg', 'image/jpeg'],
    ['/l/meet.jpg', 'image/jpeg'],
    ['/l/met.jpg', 'image/jpeg'],
    ['/l/seeker-logo.svg', 'image/svg+xml'],
    ['/l/coingecko-lockup.svg', 'image/svg+xml'],
  ]) {
    const res = await app.request(path)
    expect([path, res.status, res.headers.get('content-type')]).toEqual([path, 200, type])
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000)
  }
  expect((await app.request('/l/../routes.ts')).status).toBe(404)
})

test('120 requests from one IP in one minute pass and the 121st gets 429 rate_limited', async () => {
  const app = makeApp()
  for (let i = 0; i < 120; i++) expect((await app.request('/config', fromIp('1.2.3.4'))).status).toBe(200)
  const limited = await app.request('/config', fromIp('1.2.3.4'))
  expect(limited.status).toBe(429)
  expect((await limited.json()).error).toBe('rate_limited')
  expect((await app.request('/config', fromIp('5.6.7.8'))).status).toBe(200)
})

test('the limit resets after one minute', async () => {
  let clock = 0
  const app = makeApp(() => clock)
  for (let i = 0; i < 121; i++) await app.request('/config', fromIp('1.2.3.4'))
  clock += minute
  expect((await app.request('/config', fromIp('1.2.3.4'))).status).toBe(200)
})

test('requests with a live session count per profile, not per shared venue IP', async () => {
  const { app, tokens } = await withSessions()
  for (let i = 0; i < 120; i++) await app.request('/config', venue(tokens[0]!))
  expect((await app.request('/config', venue(tokens[1]!))).status).toBe(429)
  expect((await app.request('/config', venue(tokens[2]!))).status).toBe(200)
  expect((await app.request('/config', fromIp('9.9.9.9'))).status).toBe(200)
})

test('a made-up bearer token counts per address, so it opens no limit of its own', async () => {
  const app = makeApp()
  for (let i = 0; i < 120; i++) await app.request('/config', venue(`fake-${i}`))
  expect((await app.request('/config', venue('fake-x'))).status).toBe(429)
  expect((await app.request('/auth/nonce', { method: 'POST', ...venue('fake-y') })).status).toBe(429)
})

test('WebSocket upgrades with a token in the query count per profile, not per venue IP', async () => {
  const { app, tokens } = await withSessions()
  const upgrade = (token?: string) =>
    app.request(token ? `/ws?token=${token}` : '/ws', { headers: { 'x-forwarded-for': '9.9.9.9' } })
  for (let i = 0; i < 120; i++) await upgrade(tokens[0])
  expect((await upgrade(tokens[1])).status).toBe(429)
  expect((await upgrade(tokens[2])).status).toBe(400)
  expect((await upgrade()).status).toBe(401)
})

test('behind a Cloudflare edge the limit counts per CF-Connecting-IP; from anywhere else that header is ignored', async () => {
  const app = makeApp()
  const viaEdge = (client: string) => ({
    headers: { 'x-forwarded-for': '1.2.3.4, 104.16.0.1', 'cf-connecting-ip': client },
  })
  for (let i = 0; i < 120; i++) await app.request('/config', viaEdge('5.5.5.5'))
  expect((await app.request('/config', viaEdge('5.5.5.5'))).status).toBe(429)
  expect((await app.request('/config', viaEdge('6.6.6.6'))).status).toBe(200)
  const spoofed = (i: number) => ({ headers: { 'x-forwarded-for': '7.7.7.7', 'cf-connecting-ip': `9.9.${i}.1` } })
  for (let i = 0; i < 120; i++) await app.request('/config', spoofed(i))
  expect((await app.request('/config', spoofed(200))).status).toBe(429)
})

test('IPv6 clients count per /64, so rotating inside one line opens no new limit', async () => {
  const app = makeApp()
  for (let i = 0; i < 120; i++) await app.request('/config', fromIp(`2001:db8:1:2::${i.toString(16)}`))
  expect((await app.request('/config', fromIp('2001:0db8:0001:0002:ffff:0:0:9'))).status).toBe(429)
  expect((await app.request('/config', fromIp('2001:db8:1:3::1'))).status).toBe(200)
  expect((await app.request('/config', fromIp('::ffff:1.2.3.4'))).status).toBe(200)
})

test('a body over 16 KB gets 413', async () => {
  const response = await makeApp().request('/health', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pad: 'x'.repeat(16 * 1024) }),
  })
  expect(response.status).toBe(413)
  expect((await response.json()).error).toBe('payload_too_large')
})

test('an unknown route gets 404 with the error shape', async () => {
  const response = await makeApp().request('/nope')
  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: 'not_found', message: 'No route for GET /nope' })
})

test('a NUL character in the path or the query gets 400, because Postgres text cannot hold it', async () => {
  for (const path of ['/rooms/a%00b', '/feed?cursor=%00']) {
    const response = await makeApp().request(path)
    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe('bad_request')
  }
})

test('a signed-in request reads its session once, for the rate limit and for the route', async () => {
  const deps = makeDeps({ now: () => 0 })
  await deps.db`insert into profiles (id, address, created_at) values ('p1', 'p1', 'now')`
  const token = await createSession(deps.db, 'p1', 0)
  let reads = 0
  const counted = new Proxy(deps.db, {
    apply(target, self, args: [TemplateStringsArray, ...unknown[]]) {
      if (Array.isArray(args[0]) && args[0].join('?').includes('from sessions s join profiles')) reads++
      return Reflect.apply(target, self, args)
    },
    get(target, key) {
      const value = Reflect.get(target, key)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  const response = await createApp({ ...deps, db: counted }).request('/me/network', venue(token))
  expect(response.status).toBe(200)
  expect(reads).toBe(1)
})
