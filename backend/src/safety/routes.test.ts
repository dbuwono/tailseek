import { getAddressDecoder } from '@solana/kit'
import type { WsServerMessage } from '@tailseek/sdk'
import { afterEach, expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { createCoinGecko, type CoinGecko } from '../metrics/coingecko'
import { holdingsKey } from '../metrics/holdings'
import { holding } from '../rooms/test-members'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-09T10:00:00Z')
const CENTER = { lat: -6.2, lng: 106.8166 }
const GOOD_FIX = { lat: -6.19991, lng: 106.8166, accuracyM: 10, mocked: false }

/** A fresh app with a clock the test moves. `sent` keeps every socket message by profile. */
function setup(coingecko?: CoinGecko) {
  const state = { clock: START }
  const deps = makeDeps({ now: () => state.clock, coingecko })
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
  const user = async ({ verified = false } = {}) => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    await deps.db`insert into profiles (id, address, sgt_mint, created_at)
                  values (${id}, ${address}, ${verified ? `mint-${id}` : null}, 'now')`
    return { id, address, token: await createSession(deps.db, id, state.clock) }
  }
  const room = async (host: { token: string }, isPublic = false) => {
    const body = { name: 'Solana meetup', ...CENTER, radiusM: 50, isPublic }
    return (await (await send('POST', '/rooms', body, host.token)).json()).roomId as string
  }
  const join = (roomId: string, who: { token: string }, preset = 'social') =>
    send('POST', `/rooms/${roomId}/join`, { ...GOOD_FIX, preset }, who.token)
  const messages = (who: { id: string }, t: WsServerMessage['t']) =>
    sent.filter(({ profileId, message }) => profileId === who.id && message.t === t).map(({ message }) => message)
  const serve = () => {
    const server = Bun.serve({ port: 0, fetch: app.fetch, websocket: deps.hub.websocket })
    servers.push(server)
    return server.url.host
  }
  /** A request with a content-length whose body arrives only after `release()`, as from a slow phone. */
  const held = (method: string, path: string, body: unknown, token: string) => {
    const bytes = new TextEncoder().encode(JSON.stringify(body))
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const stream = new ReadableStream({
      async pull(controller) {
        await gate
        controller.enqueue(bytes)
        controller.close()
      },
    })
    const response = app.request(path, {
      method,
      headers: {
        'content-type': 'application/json',
        'content-length': String(bytes.length),
        'x-forwarded-for': '2.2.2.2',
        authorization: `Bearer ${token}`,
      },
      body: stream,
      duplex: 'half',
    } as RequestInit)
    return { response, release }
  }
  return { state, deps, send, user, room, join, messages, serve, held }
}

const servers: { stop(force?: boolean): void }[] = []
afterEach(() => servers.splice(0).forEach((server) => server.stop(true)))

/** A WebSocket client; `closed` gives the close code. */
async function connect(host: string, token: string) {
  const ws = new WebSocket(`ws://${host}/ws?token=${token}`)
  const closed = new Promise<number>((resolve) => (ws.onclose = (event) => resolve(event.code)))
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = reject
  })
  return { closed }
}

const errorOf = async (response: Response) => [response.status, (await response.json()).error]
const flush = () => Bun.sleep(150)
const count = async (t: ReturnType<typeof setup>, sql: string, ...args: string[]) =>
  (await t.deps.db.unsafe<{ n: number }[]>(`select count(*)::int as n from ${sql}`, args))[0]!.n
const rows = async (query: PromiseLike<unknown[]>) => [...(await query)]

test('a block hides both people from each other in the room, at once', async () => {
  const t = setup()
  const [a, b] = [await t.user(), await t.user()]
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
  const [a, b] = [await t.user(), await t.user()]
  expect((await t.send('POST', '/blocks', { address: b.address }, a.token)).status).toBe(204)
  expect((await t.send('POST', '/blocks', { address: b.address }, a.token)).status).toBe(204)
  expect(await count(t, 'blocks')).toBe(1)
  const stranger: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
  expect(await errorOf(await t.send('POST', '/blocks', { address: a.address }, a.token))).toEqual([400, 'bad_request'])
  expect((await t.send('POST', '/blocks', { address: stranger }, a.token)).status).toBe(204)
  for (const body of [{}, { address: 42 }, { address: 'not-an-address' }, null])
    expect(await errorOf(await t.send('POST', '/blocks', body, a.token))).toEqual([400, 'bad_request'])
  expect(await errorOf(await t.send('POST', '/blocks', { address: b.address }))).toEqual([401, 'unauthorized'])
  expect(await count(t, 'blocks')).toBe(1)
})

test('a report keeps the reporter, the address, the room and the reason; a second one replaces the first', async () => {
  const t = setup()
  const [a, b] = [await t.user(), await t.user()]
  const roomId = await t.room(a)
  const reports = () => rows(t.deps.db`select * from reports`)
  const report = (body: unknown, token = a.token) => t.send('POST', '/reports', body, token)

  expect((await report({ address: b.address, roomId, reason: '  spam  ' })).status).toBe(204)
  expect(await reports()).toEqual([
    {
      id: expect.any(Number),
      reporter_profile_id: a.id,
      target_address: b.address,
      room_id: roomId,
      reason: 'spam',
      created_at: new Date('2026-12-09T10:00:00.000Z'),
    },
  ])
  t.state.clock += 60_000
  expect((await report({ address: b.address, reason: 'he followed me' })).status).toBe(204)
  expect(await reports()).toEqual([
    expect.objectContaining({
      room_id: null,
      reason: 'he followed me',
      created_at: new Date('2026-12-09T10:01:00.000Z'),
    }),
  ])
  expect((await report({ address: a.address, reason: 'spam' }, b.token)).status).toBe(204)
  expect(await reports()).toHaveLength(2)
})

test('a report needs an address that is not yours, a known room if any, and a reason of 1 to 500 characters', async () => {
  const t = setup()
  const [a, b] = [await t.user(), await t.user()]
  const stranger: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
  const report = (body: unknown) => t.send('POST', '/reports', body, a.token)
  expect(await errorOf(await report({ address: a.address, reason: 'spam' }))).toEqual([400, 'bad_request'])
  expect((await report({ address: stranger, reason: 'spam' })).status).toBe(204)
  expect(await count(t, 'reports')).toBe(0)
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

test('a room that goes while a report waits for the write lock gives 404 and stores no report', async () => {
  const t = setup()
  const [a, b] = [await t.user(), await t.user()]
  const roomId = await t.room(a)
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const removal = t.deps.write(async (tx) => {
    await tx`delete from rooms where id = ${roomId}`
    await gate
  })
  const response = t.send('POST', '/reports', { address: b.address, roomId, reason: 'spam' }, a.token)
  await Bun.sleep(100)
  release()
  await removal

  expect(await errorOf(await response)).toEqual([404, 'not_found'])
  expect(await count(t, 'reports')).toBe(0)
})

for (const blocker of ['sender', 'receiver'] as const)
  test(`after the ${blocker} of a wave blocks, neither person lists the wave or the contact of the other`, async () => {
    const t = setup()
    const [a, b] = [await t.user(), await t.user()]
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
  const host = await t.user({ verified: true })
  const guests = [await t.user(), await t.user(), await t.user()]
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
    room: { id: roomId, name: 'Solana meetup', description: null, radiusM: 50, closedAt: '2026-12-09T10:02:00.000Z' },
    aggregates: { memberCount: 4, ghostCount: 0, sharedBag: [], roomPnlPct: null, fearGreed: null, pulsePct: null },
    quotes: [],
    recordedAt: '2026-12-09T10:00:00.000Z',
  })
  const [{ data: stored }] = await t.deps.db<{ data: unknown }[]>`select data from room_snapshots`
  const data = JSON.stringify(stored)
  for (const who of [host, ...guests]) {
    expect(data).not.toContain(who.address)
    expect(data).not.toContain(who.id)
  }
})

test('with the same member count the later numbers win, and a room that ends at its time keeps its record', async () => {
  const t = setup()
  const host = await t.user({ verified: true })
  const guests = [await t.user(), await t.user()]
  const roomId = await t.room(host, true)
  for (const who of [host, ...guests]) await t.join(roomId, who)
  await flush()
  t.state.clock += 60_000
  await t.join(roomId, guests[0]!, 'ghost')
  await flush()
  t.state.clock += 12 * 3_600_000
  await t.deps.live.sweep(t.deps.write)

  expect(await (await t.send('GET', `/rooms/${roomId}/public`)).json()).toMatchObject({
    room: { id: roomId, closedAt: '2026-12-09T22:01:00.000Z' },
    aggregates: { memberCount: 3, ghostCount: 1 },
    recordedAt: '2026-12-09T10:01:00.000Z',
  })
})

test('a public room that never had 3 members keeps no record, and a private room keeps one that spectate never serves', async () => {
  const t = setup()
  const host = await t.user({ verified: true })
  const guests = [await t.user(), await t.user()]
  const hidden = await t.room(host)
  for (const who of [host, ...guests]) await t.join(hidden, who)
  await flush()
  const small = await t.room(host, true)
  for (const who of [host, guests[0]!]) await t.join(small, who)
  await flush()
  for (const roomId of [hidden, small]) await t.send('POST', `/rooms/${roomId}/close`, undefined, host.token)

  expect(await rows(t.deps.db`select room_id from room_snapshots`)).toEqual([{ room_id: hidden }])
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
    const host = await t.user({ verified: true })
    const everyone = [host, await t.user(), await t.user()]
    const roomId = await t.room(host, true)
    for (const who of everyone) await t.join(roomId, who)
    await flush()
    for (const who of everyone) t.deps.live.setMetrics(who.id, structuredClone(metrics))
    await flush()
    await t.deps.live.sweep(t.deps.write)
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
  const host = await t.user({ verified: true })
  const roomId = await t.room(host, true)
  for (const who of [host, await t.user(), await t.user()]) await t.join(roomId, who)
  await flush()
  t.state.clock += 12 * 3_600_000

  expect(await (await t.send('GET', `/rooms/${roomId}/public`)).json()).toMatchObject({
    room: { id: roomId, closedAt: '2026-12-09T22:00:00.000Z' },
    aggregates: { memberCount: 3 },
  })
  await t.deps.db`update profiles set sgt_mint = null where id = ${host.id}`
  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/public`))).toEqual([404, 'not_found'])
})

test('a record that cannot be written still lets the room update go out', async () => {
  const t = setup()
  const host = await t.user({ verified: true })
  const guests = [await t.user(), await t.user()]
  const roomId = await t.room(host, true)
  await t.deps.db`alter table room_snapshots add constraint refuse_all check (false) not valid`
  try {
    for (const who of [host, ...guests]) await t.join(roomId, who)
    await flush()

    for (const who of [host, ...guests])
      expect(t.messages(who, 'room').at(-1)).toMatchObject({ aggregates: { memberCount: 3 } })
    expect(await count(t, 'room_snapshots')).toBe(0)
  } finally {
    await t.deps.db`alter table room_snapshots drop constraint refuse_all`
  }
})

test('deleting the account removes what the user made and keeps what others made about the address', async () => {
  const t = setup()
  const [a, b, c] = [await t.user(), await t.user(), await t.user()]
  const roomId = await t.room(b)
  await t.join(roomId, b)
  await t.join(roomId, a)
  const { waveId } = await (await t.send('POST', `/rooms/${roomId}/waves`, { to: b.address }, a.token)).json()
  await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token)
  expect((await t.send('POST', '/handshakes', { waveId }, a.token)).status).toBe(200)
  await t.send('POST', '/reports', { address: b.address, reason: 'spam' }, a.token)
  await t.send('POST', '/reports', { address: a.address, reason: 'spam' }, b.token)
  await t.send('POST', '/blocks', { address: c.address }, a.token)
  await t.send('POST', '/blocks', { address: a.address }, c.token)
  const { db } = t.deps
  await db`insert into badges (profile_id, badge_id, earned_at) values (${a.id}, 'first-handshake', 'now')`
  for (const who of [a, b])
    await db`
      insert into wallet_metrics_cache (address, status, data, fetched_at) values (${who.address}, 'ready', '{}', 'now')
      on conflict (address) do update set status = excluded.status, data = excluded.data, fetched_at = excluded.fetched_at`
  await db`
    insert into nonces (nonce, address, payload, expires_at)
    values ('n1', ${a.address}, '{}', '9999-01-01T00:00:00.000Z')`
  for (const who of [a, b])
    await db`
      insert into token_cache (key, data, expires_at) values (${holdingsKey(who.address)}, '[]', '9999-01-01T00:00:00.000Z')
      on conflict (key) do update set data = excluded.data, expires_at = excluded.expires_at`
  const second = await createSession(db, a.id, t.state.clock)

  expect((await t.send('DELETE', '/me', undefined, a.token)).status).toBe(204)

  for (const token of [a.token, second])
    expect(await errorOf(await t.send('GET', '/me', undefined, token))).toEqual([401, 'unauthorized'])
  expect(await count(t, 'profiles where id = $1', a.id)).toBe(0)
  expect(await count(t, 'sessions where profile_id = $1', a.id)).toBe(0)
  expect(await count(t, 'waves')).toBe(0)
  expect(await count(t, 'handshakes')).toBe(0)
  expect(await rows(db`select reporter_profile_id, target_address from reports`)).toEqual([
    { reporter_profile_id: b.id, target_address: a.address },
  ])
  expect(await rows(db`select blocker_profile_id, blocked_address from blocks`)).toEqual([
    { blocker_profile_id: c.id, blocked_address: a.address },
  ])
  expect(await count(t, 'badges')).toBe(0)
  expect(await rows(db`select address from wallet_metrics_cache`)).toEqual([{ address: b.address }])
  expect(await count(t, 'nonces')).toBe(0)
  expect(await rows(db`select key from token_cache`)).toEqual([{ key: holdingsKey(b.address) }])
  expect(await count(t, 'profiles')).toBe(2)
})

test('deleting the account leaves the room, closes the rooms the user hosts and closes its sockets with 4001', async () => {
  const t = setup()
  const host = t.serve()
  const [a, b, c] = [await t.user(), await t.user(), await t.user()]
  const own = await t.room(a)
  await t.join(own, c)
  const other = await t.room(b)
  await t.join(other, b)
  await t.join(other, a)
  const socket = await connect(host, a.token)
  await flush()
  expect(t.messages(b, 'room').at(-1)).toMatchObject({ aggregates: { memberCount: 2 } })

  expect((await t.send('DELETE', '/me', undefined, a.token)).status).toBe(204)

  expect(await socket.closed).toBe(4001)
  await flush()
  expect(t.messages(b, 'room').at(-1)).toMatchObject({ aggregates: { memberCount: 1 }, members: [] })
  expect(t.messages(c, 'removed')).toEqual([{ t: 'removed', roomId: own, reason: 'closed' }])
  expect(await rows(t.deps.db`select lat, closed_at from rooms where id = ${own}`)).toEqual([
    { lat: null, closed_at: new Date('2026-12-09T10:00:00.000Z') },
  ])
  expect(await rows(t.deps.db`select closed_at from rooms where id = ${other}`)).toEqual([{ closed_at: null }])
})

test('a wallet scan that ends after the delete stores no metrics', async () => {
  let open = () => {}
  const gate = new Promise<void>((resolve) => (open = resolve))
  const fetch = async () => {
    await gate
    return new Response('{}', { status: 500 })
  }
  const t = setup(createCoinGecko({ apiKey: 'test-key', fetch }))
  const a = await t.user()
  const roomId = await t.room(a)
  await t.join(roomId, a)

  expect((await t.send('DELETE', '/me', undefined, a.token)).status).toBe(204)
  open()
  await flush()

  expect(await count(t, 'wallet_metrics_cache')).toBe(0)
})

test('a request that waits for its body while the account is deleted gets 401 and changes nothing', async () => {
  const t = setup()
  const [a, b] = [await t.user({ verified: true }), await t.user()]
  const roomId = await t.room(b)
  const requests = [
    t.held('POST', '/rooms', { name: 'late', ...CENTER, radiusM: 50, isPublic: false }, a.token),
    t.held('POST', `/rooms/${roomId}/join`, { ...GOOD_FIX, preset: 'social' }, a.token),
    t.held('PUT', '/me/privacy', { preset: 'open', toggles: {}, autoApprove: false, hiddenTokens: [] }, a.token),
    t.held('POST', '/blocks', { address: b.address }, a.token),
    t.held('POST', '/reports', { address: b.address, reason: 'spam' }, a.token),
  ]
  await Bun.sleep(50)

  expect((await t.send('DELETE', '/me', undefined, a.token)).status).toBe(204)
  for (const request of requests) request.release()

  for (const request of requests) expect(await errorOf(await request.response)).toEqual([401, 'unauthorized'])
  expect(await count(t, 'rooms where host_profile_id = $1', a.id)).toBe(0)
  expect(await count(t, 'blocks')).toBe(0)
  expect(await count(t, 'reports')).toBe(0)
  expect(t.deps.live.count(roomId)).toBe(0)
})

test('the rooms of a deleted account close in the same transaction, so a crash after it leaves no open center', async () => {
  const t = setup()
  const a = await t.user()
  const roomId = await t.room(a)
  t.deps.hub.drop = () => {
    throw new Error('crash after the commit')
  }

  expect((await t.send('DELETE', '/me', undefined, a.token)).status).toBe(500)

  expect(await count(t, 'profiles')).toBe(0)
  expect(await rows(t.deps.db`select lat, lng, closed_at from rooms where id = ${roomId}`)).toEqual([
    { lat: null, lng: null, closed_at: new Date('2026-12-09T10:00:00.000Z') },
  ])
})

test('a crash inside the delete write rolls the whole delete back', async () => {
  const t = setup()
  const a = await t.user()
  const roomId = await t.room(a)
  t.deps.live.forget = () => {
    throw new Error('crash inside the write')
  }

  expect((await t.send('DELETE', '/me', undefined, a.token)).status).toBe(500)

  expect(await count(t, 'profiles')).toBe(1)
  expect(await rows(t.deps.db`select lat, closed_at from rooms where id = ${roomId}`)).toEqual([
    { lat: CENTER.lat, closed_at: null },
  ])
})

test('a join that waits for its body while the account is deleted gets gone, and the user is in no room after', async () => {
  const t = setup()
  const [a, b] = [await t.user(), await t.user()]
  const roomId = await t.room(b)
  expect((await t.join(roomId, a)).status).toBe(200)
  expect(t.deps.live.count(roomId)).toBe(1)
  const late = t.held('POST', `/rooms/${roomId}/join`, { ...GOOD_FIX, preset: 'social' }, a.token)
  await Bun.sleep(50)

  expect((await t.send('DELETE', '/me', undefined, a.token)).status).toBe(204)
  late.release()

  const response = await late.response
  expect([response.status, await response.json()]).toEqual([
    401,
    { error: 'unauthorized', message: 'This account is gone. Sign in again.' },
  ])
  expect(t.deps.live.count(roomId)).toBe(0)
  expect(await errorOf(await t.join(roomId, a))).toEqual([401, 'unauthorized'])
  expect(t.deps.live.count(roomId)).toBe(0)
})

test('a join that waits for the write lock before the delete is undone by the delete', async () => {
  const t = setup()
  const [a, b] = [await t.user(), await t.user()]
  const roomId = await t.room(b)
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const busy = t.deps.write(() => gate)
  const join = t.join(roomId, a)
  await Bun.sleep(50)
  const removal = t.send('DELETE', '/me', undefined, a.token)
  await Bun.sleep(50)
  release()
  await busy

  expect((await join).status).toBe(200)
  expect((await removal).status).toBe(204)
  expect(t.deps.live.count(roomId)).toBe(0)
})

test('a new sign-in with the wallet of a deleted account stays blocked by the people who blocked it', async () => {
  const t = setup()
  const [a, c] = [await t.user(), await t.user()]
  await t.send('POST', '/blocks', { address: a.address }, c.token)
  await t.send('DELETE', '/me', undefined, a.token)
  const id = crypto.randomUUID()
  await t.deps.db`insert into profiles (id, address, created_at) values (${id}, ${a.address}, 'now')`
  const again = { id, token: await createSession(t.deps.db, id, t.state.clock) }
  const roomId = await t.room(c)
  await t.join(roomId, c)
  await t.join(roomId, again)

  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/members/${a.address}`, undefined, c.token))).toEqual([
    404,
    'not_found',
  ])
})

test('the privacy policy and the terms are HTML pages that need no session', async () => {
  const t = setup()
  const page = async (path: string) => {
    const response = await t.send('GET', path)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toStartWith('text/html')
    return await response.text()
  }
  const privacy = await page('/legal/privacy')
  for (const fact of [
    'wallet address',
    'one location fix',
    'drop it',
    'inside or outside',
    'Delete account',
    'CoinGecko',
    'memo transaction on Solana',
    'Direct messages',
    'not end-to-end encrypted',
    'how far you have read the thread, and when you read it',
    'direct message threads',
    'does not overwrite a deleted value',
    'any database backup',
    'Jupiter',
    'the room ID',
  ])
    expect(privacy).toContain(fact)
  const terms = await page('/legal/terms')
  for (const fact of ['not financial advice', 'Jupiter', 'takes no fee', 'cannot be undone'])
    expect(terms).toContain(fact)
})

test('deleting the account deletes its room visits and the profile row', async () => {
  const t = setup()
  const a = await t.user()
  const b = await t.user()
  const roomId = await t.room(a)
  await t.join(roomId, a)
  await t.join(roomId, b)
  expect(await count(t, 'room_visits')).toBe(2)

  expect((await t.send('DELETE', '/me', undefined, a.token)).status).toBe(204)

  expect(await rows(t.deps.db`select profile_id from room_visits`)).toEqual([{ profile_id: b.id }])
  expect(await rows(t.deps.db`select 1 from profiles where id = ${a.id}`)).toEqual([])
})
