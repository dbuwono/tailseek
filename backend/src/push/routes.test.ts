import { PUSH_LIMITS } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-12T10:00:00Z')
const token = (n: number) => `phone-${n}:${'a'.repeat(40)}`

/** An app with two users; `call` sends a JSON body with a user's session, or with none. */
async function setup() {
  const state = { clock: START }
  const deps = makeDeps({ now: () => state.clock })
  const app = createApp(deps)
  const user = async (id: string) => {
    await deps.db`insert into profiles (id, address, created_at) values (${id}, ${`addr-${id}`}, 'now')`
    return { id, session: await createSession(deps.db, id, START) }
  }
  const call = (method: string, who: { session: string } | null, body: unknown) =>
    app.request('/me/push-token', {
      method,
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '4.4.4.4',
        ...(who && { authorization: `Bearer ${who.session}` }),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  const rows = async () => [
    ...(await deps.db`select token, profile_id, updated_at from push_tokens order by updated_at, token`),
  ]
  return { deps, state, user, call, rows }
}

test('a put keeps the token for the caller; the same token from another wallet moves to it', async () => {
  const t = await setup()
  const [ana, bob] = [await t.user('ana'), await t.user('bob')]
  expect((await t.call('PUT', ana, { token: token(1) })).status).toBe(204)
  expect(await t.rows()).toEqual([{ token: token(1), profile_id: 'ana', updated_at: new Date(START) }])
  t.state.clock += 1000
  expect((await t.call('PUT', ana, { token: token(1) })).status).toBe(204)
  expect(await t.rows()).toEqual([{ token: token(1), profile_id: 'ana', updated_at: new Date(START + 1000) }])
  expect((await t.call('PUT', bob, { token: token(1) })).status).toBe(204)
  expect(await t.rows()).toEqual([{ token: token(1), profile_id: 'bob', updated_at: new Date(START + 1000) }])
})

test('a profile keeps its 5 newest tokens; the tokens of others stay', async () => {
  const t = await setup()
  const [ana, bob] = [await t.user('ana'), await t.user('bob')]
  await t.call('PUT', bob, { token: token(99) })
  for (let n = 1; n <= PUSH_LIMITS.maxTokens + 2; n++) {
    t.state.clock += 1000
    expect((await t.call('PUT', ana, { token: token(n) })).status).toBe(204)
  }
  const rows = await t.rows()
  expect(rows.filter((row) => row.profile_id === 'ana').map((row) => row.token)).toEqual([3, 4, 5, 6, 7].map(token))
  expect(rows.filter((row) => row.profile_id === 'bob')).toHaveLength(1)
})

test('a bad token gives 400 bad_request and stores nothing; no session gives 401', async () => {
  const t = await setup()
  const ana = await t.user('ana')
  for (const body of [
    { token: 'short' },
    { token: `${'a'.repeat(40)} b` },
    { token: 'a'.repeat(PUSH_LIMITS.maxTokenLength + 1) },
    { token: 42 },
    {},
    'not json',
  ]) {
    const res = await t.call('PUT', ana, body)
    expect([res.status, await res.json()]).toMatchObject([400, { error: 'bad_request' }])
  }
  expect((await t.call('PUT', null, { token: token(1) })).status).toBe(401)
  expect(await t.rows()).toEqual([])
})

test('a delete needs only the token, also with no session; an account delete takes all its tokens', async () => {
  const t = await setup()
  const [ana, bob] = [await t.user('ana'), await t.user('bob')]
  await t.call('PUT', ana, { token: token(1) })
  await t.call('PUT', ana, { token: token(2) })
  await t.call('PUT', bob, { token: token(3) })
  expect((await t.call('DELETE', null, { token: token(1) })).status).toBe(204)
  expect((await t.call('DELETE', null, { token: token(9) })).status).toBe(204)
  expect((await t.rows()).map((row) => row.token)).toEqual([token(2), token(3)])
  const bad = await t.call('DELETE', null, { token: 'short' })
  expect([bad.status, await bad.json()]).toMatchObject([400, { error: 'bad_request' }])
  const gone = await createApp(t.deps).request('/me', {
    method: 'DELETE',
    headers: { authorization: `Bearer ${ana.session}`, 'x-forwarded-for': '4.4.4.4' },
  })
  expect(gone.status).toBe(204)
  expect((await t.rows()).map((row) => row.token)).toEqual([token(3)])
})

test('a random token of the longest length is stored', async () => {
  const t = await setup()
  const ana = await t.user('ana')
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_:-'
  const long = Array.from(
    crypto.getRandomValues(new Uint8Array(PUSH_LIMITS.maxTokenLength)),
    (n) => alphabet[n % 65],
  ).join('')
  expect((await t.call('PUT', ana, { token: long })).status).toBe(204)
  expect((await t.rows()).map((row) => row.token)).toEqual([long])
})

test('an account deleted while the put body arrives gets 401 and stores no token', async () => {
  const t = await setup()
  const ana = await t.user('ana')
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const bytes = new TextEncoder().encode(JSON.stringify({ token: token(1) }))
  const body = new ReadableStream({
    async pull(controller) {
      await gate
      controller.enqueue(bytes)
      controller.close()
    },
  })
  const put = createApp(t.deps).request('/me/push-token', {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${ana.session}`,
      'content-type': 'application/json',
      'content-length': String(bytes.length),
      'x-forwarded-for': '4.4.4.4',
    },
    body,
    duplex: 'half',
  } as RequestInit)
  await Bun.sleep(50)
  await t.deps.write((tx) => tx`delete from profiles where id = 'ana'`)
  release()
  const res = await put
  expect([res.status, await res.json()]).toMatchObject([401, { error: 'unauthorized' }])
  expect(await t.rows()).toEqual([])
})
