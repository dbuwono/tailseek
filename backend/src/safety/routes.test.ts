import { getAddressDecoder } from '@solana/kit'
import type { WsServerMessage } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-09T10:00:00Z')
const CENTER = { lat: -6.2, lng: 106.8166 }
const GOOD_FIX = { lat: -6.19991, lng: 106.8166, accuracyM: 10, mocked: false }

/** A fresh app with a clock the test moves. `sent` keeps every socket message by profile. */
function setup() {
  const state = { clock: START }
  const deps = makeDeps({ now: () => state.clock })
  const sent: { profileId: string; message: WsServerMessage }[] = []
  const hubSend = deps.hub.send
  deps.hub.send = (profileId, message) => {
    sent.push({ profileId, message })
    hubSend(profileId, message)
  }
  const app = createApp(deps)
  const send = (method: string, path: string, body?: unknown, token?: string) =>
    app.request(path, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '2.2.2.2',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const user = ({ verified = false } = {}) => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    deps.db.run('insert into profiles (id, address, sgt_mint, created_at) values (?, ?, ?, ?)', [
      id,
      address,
      verified ? `mint-${id}` : null,
      'now',
    ])
    return { id, address, token: createSession(deps.db, id, state.clock) }
  }
  const room = async (host: { token: string }, isPublic = false) => {
    const body = { name: 'Solana meetup', ...CENTER, radiusM: 50, isPublic }
    return (await (await send('POST', '/rooms', body, host.token)).json()).roomId as string
  }
  const join = (roomId: string, who: { token: string }, preset = 'social') =>
    send('POST', `/rooms/${roomId}/join`, { ...GOOD_FIX, preset }, who.token)
  const messages = (who: { id: string }, t: WsServerMessage['t']) =>
    sent.filter(({ profileId, message }) => profileId === who.id && message.t === t).map(({ message }) => message)
  return { state, deps, send, user, room, join, messages }
}

const errorOf = async (response: Response) => [response.status, (await response.json()).error]
const flush = () => Bun.sleep(150)
const count = (t: ReturnType<typeof setup>, sql: string, ...args: string[]) =>
  (t.deps.db.query(`select count(*) as n from ${sql}`).get(...args) as { n: number }).n

test('a block hides both people from each other in the room, at once', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  const roomId = await t.room(a)
  await t.join(roomId, a)
  await t.join(roomId, b)
  expect((await t.send('GET', `/rooms/${roomId}/members/${b.address}`, undefined, a.token)).status).toBe(200)

  expect((await t.send('POST', '/blocks', { address: b.address }, a.token)).status).toBe(204)

  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/members/${b.address}`, undefined, a.token))).toEqual([
    404,
    'not_found',
  ])
  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/members/${a.address}`, undefined, b.token))).toEqual([
    404,
    'not_found',
  ])
  await flush()
  const last = (who: { id: string }) => t.messages(who, 'room').at(-1)
  expect(last(a)).toMatchObject({ members: [] })
  expect(last(b)).toMatchObject({ members: [] })
  const sent = t.messages(b, 'room').length
  expect((await t.send('POST', '/blocks', { address: b.address }, a.token)).status).toBe(204)
  await flush()
  expect(t.messages(b, 'room')).toHaveLength(sent)
})

test('a second block of the same person is one row; yourself is 400, no address 400, a stranger 204 with no row', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  expect((await t.send('POST', '/blocks', { address: b.address }, a.token)).status).toBe(204)
  expect((await t.send('POST', '/blocks', { address: b.address }, a.token)).status).toBe(204)
  expect(t.deps.db.query('select count(*) as n from blocks').get()).toEqual({ n: 1 })
  const stranger: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
  expect(await errorOf(await t.send('POST', '/blocks', { address: a.address }, a.token))).toEqual([400, 'bad_request'])
  expect((await t.send('POST', '/blocks', { address: stranger }, a.token)).status).toBe(204)
  for (const body of [{}, { address: 42 }, { address: 'not-an-address' }, null])
    expect(await errorOf(await t.send('POST', '/blocks', body, a.token))).toEqual([400, 'bad_request'])
  expect(await errorOf(await t.send('POST', '/blocks', { address: b.address }))).toEqual([401, 'unauthorized'])
  expect(t.deps.db.query('select count(*) as n from blocks').get()).toEqual({ n: 1 })
})

test('a report keeps the reporter, the address, the room and the reason; a second one replaces the first', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  const roomId = await t.room(a)
  const reports = () => t.deps.db.query('select * from reports').all()
  const report = (body: unknown, token = a.token) => t.send('POST', '/reports', body, token)

  expect((await report({ address: b.address, roomId, reason: '  spam  ' })).status).toBe(204)
  expect(reports()).toEqual([
    {
      id: expect.any(Number),
      reporter_profile_id: a.id,
      target_address: b.address,
      room_id: roomId,
      reason: 'spam',
      created_at: '2026-12-09T10:00:00.000Z',
    },
  ])
  t.state.clock += 60_000
  expect((await report({ address: b.address, reason: 'he followed me' })).status).toBe(204)
  expect(reports()).toEqual([
    expect.objectContaining({ room_id: null, reason: 'he followed me', created_at: '2026-12-09T10:01:00.000Z' }),
  ])
  expect((await report({ address: a.address, reason: 'spam' }, b.token)).status).toBe(204)
  expect(reports()).toHaveLength(2)
})

test('a report needs an address that is not yours, a known room if any, and a reason of 1 to 500 characters', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  const stranger: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
  const report = (body: unknown) => t.send('POST', '/reports', body, a.token)
  expect(await errorOf(await report({ address: a.address, reason: 'spam' }))).toEqual([400, 'bad_request'])
  expect((await report({ address: stranger, reason: 'spam' })).status).toBe(204)
  expect(count(t, 'reports')).toBe(0)
  expect(await errorOf(await report({ address: b.address, roomId: 'f'.repeat(32), reason: 'spam' }))).toEqual([
    404,
    'not_found',
  ])
  for (const body of [
    { address: b.address },
    { address: b.address, reason: '   ' },
    { address: b.address, reason: 'x'.repeat(501) },
    { address: b.address, reason: '😀'.repeat(501) },
    { address: b.address, reason: 42 },
    { address: b.address, roomId: 7, reason: 'spam' },
    { address: 'nope', reason: 'spam' },
    null,
  ])
    expect(await errorOf(await report(body))).toEqual([400, 'bad_request'])
  expect((await report({ address: b.address, reason: 'x'.repeat(500) })).status).toBe(204)
  expect((await report({ address: b.address, reason: '😀'.repeat(500) })).status).toBe(204)
  expect(await errorOf(await t.send('POST', '/reports', { address: b.address, reason: 'spam' }))).toEqual([
    401,
    'unauthorized',
  ])
})

for (const blocker of ['sender', 'receiver'] as const)
  test(`after the ${blocker} of a wave blocks, neither person lists the wave or the contact of the other`, async () => {
    const t = setup()
    const [a, b] = [t.user(), t.user()]
    const roomId = await t.room(a)
    await t.join(roomId, a)
    await t.join(roomId, b)
    const { waveId } = await (await t.send('POST', `/rooms/${roomId}/waves`, { to: b.address }, a.token)).json()
    await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token)
    const listed = async (who: { token: string }) =>
      (await (await t.send('GET', `/rooms/${roomId}/waves`, undefined, who.token)).json()).waves
    expect(await listed(a)).toHaveLength(1)
    const [from, to] = blocker === 'sender' ? [a, b] : [b, a]

    await t.send('POST', '/blocks', { address: to.address }, from.token)

    expect(await listed(a)).toEqual([])
    expect(await listed(b)).toEqual([])
  })
