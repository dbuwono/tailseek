import { expect, test } from 'bun:test'

import { createApp } from './app'
import { createSession } from './auth/sessions'
import { openDb } from './db'
import { makeDeps } from './test-deps'

const minute = 60_000
const makeApp = (now: () => number = () => 0, db = openDb(':memory:')) => createApp(makeDeps({ db, now }))

/** Two live sessions for one profile, and one for a second profile, made straight in the database. */
function withSessions() {
  const db = openDb(':memory:')
  for (const id of ['p1', 'p2']) db.run("insert into profiles (id, address, created_at) values (?, ?, 'now')", [id, id])
  const tokens = [createSession(db, 'p1', 0), createSession(db, 'p1', 0), createSession(db, 'p2', 0)]
  return { app: makeApp(() => 0, db), tokens }
}

const venue = (token: string) => ({ headers: { 'x-forwarded-for': '9.9.9.9', authorization: `Bearer ${token}` } })

const fromIp = (ip: string) => ({ headers: { 'x-forwarded-for': ip } })

test('health answers ok', async () => {
  const response = await makeApp().request('/health')
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ ok: true })
})

test('120 requests from one IP in one minute pass and the 121st gets 429 rate_limited', async () => {
  const app = makeApp()
  for (let i = 0; i < 120; i++) expect((await app.request('/health', fromIp('1.2.3.4'))).status).toBe(200)
  const limited = await app.request('/health', fromIp('1.2.3.4'))
  expect(limited.status).toBe(429)
  expect((await limited.json()).error).toBe('rate_limited')
  expect((await app.request('/health', fromIp('5.6.7.8'))).status).toBe(200)
})

test('the limit resets after one minute', async () => {
  let clock = 0
  const app = makeApp(() => clock)
  for (let i = 0; i < 121; i++) await app.request('/health', fromIp('1.2.3.4'))
  clock += minute
  expect((await app.request('/health', fromIp('1.2.3.4'))).status).toBe(200)
})

test('requests with a live session count per profile, not per shared venue IP', async () => {
  const { app, tokens } = withSessions()
  for (let i = 0; i < 120; i++) await app.request('/health', venue(tokens[0]!))
  expect((await app.request('/health', venue(tokens[1]!))).status).toBe(429)
  expect((await app.request('/health', venue(tokens[2]!))).status).toBe(200)
  expect((await app.request('/health', fromIp('9.9.9.9'))).status).toBe(200)
})

test('a made-up bearer token counts per address, so it opens no limit of its own', async () => {
  const app = makeApp()
  for (let i = 0; i < 120; i++) await app.request('/health', venue(`fake-${i}`))
  expect((await app.request('/health', venue('fake-x'))).status).toBe(429)
  expect((await app.request('/auth/nonce', { method: 'POST', ...venue('fake-y') })).status).toBe(429)
})

test('WebSocket upgrades with a token in the query count per profile, not per venue IP', async () => {
  const { app, tokens } = withSessions()
  const upgrade = (token?: string) =>
    app.request(token ? `/ws?token=${token}` : '/ws', { headers: { 'x-forwarded-for': '9.9.9.9' } })
  for (let i = 0; i < 120; i++) await upgrade(tokens[0])
  expect((await upgrade(tokens[1])).status).toBe(429)
  expect((await upgrade(tokens[2])).status).toBe(400)
  expect((await upgrade()).status).toBe(401)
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
