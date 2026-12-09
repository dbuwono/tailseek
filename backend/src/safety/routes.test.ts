import { getAddressDecoder } from '@solana/kit'
import type { WsServerMessage } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { holding } from '../rooms/test-members'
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

test('a closed public room shows the numbers it showed with the most members, and the record names nobody', async () => {
  const t = setup()
  const host = t.user({ verified: true })
  const guests = [t.user(), t.user(), t.user()]
  const roomId = await t.room(host, true)
  for (const who of [host, ...guests]) await t.join(roomId, who)
  await flush()
  const open = await (await t.send('GET', `/rooms/${roomId}/public`)).json()
  expect(open).toMatchObject({
    room: { id: roomId, lat: CENTER.lat },
    aggregates: { memberCount: 4 },
    recordedAt: null,
  })
  t.state.clock += 60_000
  await t.send('POST', `/rooms/${roomId}/leave`, undefined, guests[0]!.token)
  await flush()
  t.state.clock += 60_000
  expect((await t.send('POST', `/rooms/${roomId}/close`, undefined, host.token)).status).toBe(204)

  const response = await t.send('GET', `/rooms/${roomId}/public`)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({
    room: { id: roomId, name: 'Solana meetup', radiusM: 50, closedAt: '2026-12-09T10:02:00.000Z' },
    aggregates: { memberCount: 4, ghostCount: 0, sharedBag: [], roomPnlPct: null, fearGreed: null, pulsePct: null },
    recordedAt: '2026-12-09T10:00:00.000Z',
  })
  const { data } = t.deps.db.query('select data from room_snapshots').get() as { data: string }
  for (const who of [host, ...guests]) {
    expect(data).not.toContain(who.address)
    expect(data).not.toContain(who.id)
  }
})

test('with the same member count the later numbers win, and a room that ends at its time keeps its record', async () => {
  const t = setup()
  const host = t.user({ verified: true })
  const guests = [t.user(), t.user()]
  const roomId = await t.room(host, true)
  for (const who of [host, ...guests]) await t.join(roomId, who)
  await flush()
  t.state.clock += 60_000
  await t.join(roomId, guests[0]!, 'ghost')
  await flush()
  t.state.clock += 12 * 3_600_000
  t.deps.live.sweep()

  expect(await (await t.send('GET', `/rooms/${roomId}/public`)).json()).toMatchObject({
    room: { id: roomId, closedAt: '2026-12-09T22:01:00.000Z' },
    aggregates: { memberCount: 3, ghostCount: 1 },
    recordedAt: '2026-12-09T10:01:00.000Z',
  })
})

test('a private room, and a public room that never had 3 members, keep no record', async () => {
  const t = setup()
  const host = t.user({ verified: true })
  const guests = [t.user(), t.user()]
  const hidden = await t.room(host)
  for (const who of [host, ...guests]) await t.join(hidden, who)
  await flush()
  const small = await t.room(host, true)
  for (const who of [host, guests[0]!]) await t.join(small, who)
  await flush()
  for (const roomId of [hidden, small]) await t.send('POST', `/rooms/${roomId}/close`, undefined, host.token)

  expect(count(t, 'room_snapshots')).toBe(0)
  for (const roomId of [hidden, small])
    expect(await errorOf(await t.send('GET', `/rooms/${roomId}/public`))).toEqual([404, 'not_found'])
})

const NUMBERS = {
  'a Shared Bag': {
    metrics: { holdings: [holding('bonk')], dna: [], valueUsd: 0, unrealizedPnlUsd: 0 },
    shows: { sharedBag: [{ token: 'bonk' }] },
  },
  'a room PnL': {
    metrics: { holdings: [], dna: [], valueUsd: 100, unrealizedPnlUsd: 10 },
    shows: { sharedBag: [], roomPnlPct: expect.any(Number) },
  },
}
for (const [kind, { metrics, shows }] of Object.entries(NUMBERS))
  test(`the record is the last room message with ${kind}, and a later tie without numbers keeps it`, async () => {
    const t = setup()
    const host = t.user({ verified: true })
    const everyone = [host, t.user(), t.user()]
    const roomId = await t.room(host, true)
    for (const who of everyone) await t.join(roomId, who)
    await flush()
    for (const who of everyone) t.deps.live.setMetrics(who.id, structuredClone(metrics))
    await flush()
    t.deps.live.sweep()
    const shown = t.messages(host, 'room').at(-1)
    expect(shown).toMatchObject({ aggregates: { memberCount: 3, ...shows } })
    t.state.clock += 60_000
    for (const who of everyone) await t.send('POST', `/rooms/${roomId}/leave`, undefined, who.token)
    for (const who of everyone) await t.join(roomId, who)
    await flush()
    expect(t.messages(host, 'room').at(-1)).toMatchObject({
      aggregates: { memberCount: 3, sharedBag: [], roomPnlPct: null },
    })

    await t.send('POST', `/rooms/${roomId}/close`, undefined, host.token)

    expect(await (await t.send('GET', `/rooms/${roomId}/public`)).json()).toMatchObject({
      aggregates: shown?.t === 'room' ? shown.aggregates : null,
      recordedAt: '2026-12-09T10:00:00.000Z',
    })
  })

test('a public room past its end time gives its record before the sweep, and none once its host has no Genesis Token', async () => {
  const t = setup()
  const host = t.user({ verified: true })
  const roomId = await t.room(host, true)
  for (const who of [host, t.user(), t.user()]) await t.join(roomId, who)
  await flush()
  t.state.clock += 12 * 3_600_000

  expect(await (await t.send('GET', `/rooms/${roomId}/public`)).json()).toMatchObject({
    room: { id: roomId, closedAt: '2026-12-09T22:00:00.000Z' },
    aggregates: { memberCount: 3 },
  })
  t.deps.db.run('update profiles set sgt_mint = null where id = ?', [host.id])
  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/public`))).toEqual([404, 'not_found'])
})

test('a record that cannot be written still lets the room update go out', async () => {
  const t = setup()
  const host = t.user({ verified: true })
  const guests = [t.user(), t.user()]
  const roomId = await t.room(host, true)
  t.deps.db.run('drop table room_snapshots')

  for (const who of [host, ...guests]) await t.join(roomId, who)
  await flush()

  for (const who of [host, ...guests])
    expect(t.messages(who, 'room').at(-1)).toMatchObject({ aggregates: { memberCount: 3 } })
})
