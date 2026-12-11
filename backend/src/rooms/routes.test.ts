import { getAddressDecoder } from '@solana/kit'
import { WS_CLOSE, type Aggregates, type WsServerMessage } from '@tailseek/sdk'
import { afterEach, expect, spyOn, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { createCoinGecko, type CoinGecko } from '../metrics/coingecko'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-09T10:00:00Z')
const CENTER = { lat: -6.2, lng: 106.8166 }
const METERS_PER_DEGREE = 111_194.93
const north = (meters: number) => ({ lat: CENTER.lat + meters / METERS_PER_DEGREE, lng: CENTER.lng })
const GOOD_FIX = { ...north(10), accuracyM: 10, mocked: false }

const servers: { stop(force?: boolean): void }[] = []
afterEach(() => servers.splice(0).forEach((server) => server.stop(true)))

/** A fresh app with a clock the test moves, and helpers that act as signed-in users. `sweep` runs as the server runs it. */
function setup(coingecko?: CoinGecko) {
  const state = { clock: START }
  const deps = makeDeps({ now: () => state.clock, coingecko })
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
  const user = async (verified = false) => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    await deps.db`insert into profiles (id, address, sgt_mint, created_at)
                  values (${id}, ${address}, ${verified ? `mint-${id}` : null}, 'now')`
    return { id, address, token: await createSession(deps.db, id, state.clock) }
  }
  const sweep = () => deps.live.sweep(deps.write)
  const createRoom = async (token: string, patch: Record<string, unknown> = {}) => {
    const body = { name: 'Solana meetup', ...CENTER, radiusM: 50, isPublic: false, ...patch }
    return (await (await send('POST', '/rooms', body, token)).json()).roomId as string
  }
  const join = (roomId: string, token: string, patch: Record<string, unknown> = {}) =>
    send('POST', `/rooms/${roomId}/join`, { ...GOOD_FIX, preset: 'social', ...patch }, token)
  const serve = () => {
    const server = Bun.serve({ port: 0, fetch: app.fetch, websocket: deps.hub.websocket })
    servers.push(server)
    return server.url.host
  }
  return { state, deps, send, user, sweep, createRoom, join, serve }
}

const errorOf = async (response: Response) => [response.status, (await response.json()).error]

/** A WebSocket client that keeps every message, so a test can wait for one or check that none came. */
async function connect(host: string, token: string) {
  const ws = new WebSocket(`ws://${host}/ws?token=${token}`)
  const inbox: WsServerMessage[] = []
  ws.onmessage = (event) => inbox.push(JSON.parse(String(event.data)))
  const closed = new Promise<number>((resolve) => (ws.onclose = (event) => resolve(event.code)))
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = reject
  })
  const until = async (match: (message: WsServerMessage) => boolean, ms = 1500) => {
    for (const end = Date.now() + ms; Date.now() < end; await Bun.sleep(10)) {
      const found = inbox.find(match)
      if (found) return found
    }
    throw new Error(`no matching message; got ${JSON.stringify(inbox)}`)
  }
  const none = async (match: (message: WsServerMessage) => boolean) => {
    await Bun.sleep(300)
    expect(inbox.filter(match)).toEqual([])
  }
  return { ws, inbox, closed, until, none, say: (message: unknown) => ws.send(JSON.stringify(message)) }
}

test('a room gets a 128-bit ID and a URL, and a public room appears on the map list', async () => {
  const t = setup()
  const host = await t.user(true)
  const response = await t.send(
    'POST',
    '/rooms',
    { name: 'Solana meetup', ...CENTER, radiusM: 50, isPublic: true },
    host.token,
  )
  expect(response.status).toBe(200)
  const { roomId, url } = await response.json()
  expect(roomId).toMatch(/^[0-9a-f]{32}$/)
  expect(url).toBe(`https://api.tailseek.test/r/${roomId}`)
  const list = await (await t.send('GET', '/rooms/public')).json()
  expect(list.rooms).toEqual([
    { id: roomId, name: 'Solana meetup', description: null, ...CENTER, radiusM: 50, memberCount: 0, topToken: null },
  ])
  expect(list.nextCursor).toBeNull()
})

test('a description is trimmed and shows on the list, the map, spectate, a join and a closed room', async () => {
  const t = setup()
  const host = await t.user(true)
  const roomId = await t.createRoom(host.token, {
    isPublic: true,
    description: '  Coffee and demos.\nBring a laptop. ',
  })
  const description = 'Coffee and demos.\nBring a laptop.'
  const bbox = `?bbox=${CENTER.lng - 1},${CENTER.lat - 1},${CENTER.lng + 1},${CENTER.lat + 1}`
  for (const path of ['/rooms/public', `/rooms/public${bbox}`])
    expect((await (await t.send('GET', path)).json()).rooms[0]).toMatchObject({ id: roomId, description })
  expect((await (await t.send('GET', `/rooms/${roomId}/public`)).json()).room).toMatchObject({ description })
  expect((await (await t.join(roomId, host.token)).json()).room).toMatchObject({ description })
  for (let i = 0; i < 2; i++) await t.join(roomId, (await t.user()).token)
  await t.sweep()
  await t.deps.tasks.settle()
  await t.send('POST', `/rooms/${roomId}/close`, undefined, host.token)
  const past = await (await t.send('GET', `/rooms/${roomId}/public`)).json()
  expect(past.recordedAt).not.toBeNull()
  expect(past.room).toMatchObject({ description })
})

test('a description is optional; blank is null; too long or hidden text gets 400 bad_description', async () => {
  const t = setup()
  const { token } = await t.user(true)
  const read = async (id: string) =>
    (await t.deps.db<{ description: string | null }[]>`select description from rooms where id = ${id}`)[0]!.description
  expect(await read(await t.createRoom(token))).toBeNull()
  expect(await read(await t.createRoom(token, { description: ' \n\t ' }))).toBeNull()
  expect(await read(await t.createRoom(token, { description: '🎉'.repeat(280) }))).toBe('🎉'.repeat(280))
  const room = { name: 'x', ...CENTER, radiusM: 50, isPublic: false }
  for (const description of [
    'x'.repeat(281),
    'a\u0007b',
    'safe \u202etxt.exe',
    'x\u2066y',
    'x\ud800y',
    '\u200b',
    'e' + '\u0301'.repeat(11),
    42,
  ])
    expect(await errorOf(await t.send('POST', '/rooms', { ...room, description }, token))).toEqual([
      400,
      'bad_description',
    ])
})

test('a public room needs a Genesis Token; a private room does not', async () => {
  const t = setup()
  const { token } = await t.user()
  const room = { name: 'x', ...CENTER, radiusM: 50 }
  expect(await errorOf(await t.send('POST', '/rooms', { ...room, isPublic: true }, token))).toEqual([
    403,
    'not_verified',
  ])
  expect((await t.send('POST', '/rooms', { ...room, isPublic: false }, token)).status).toBe(200)
  expect((await t.send('POST', '/rooms', { ...room, isPublic: true }, (await t.user(true)).token)).status).toBe(200)
  expect((await (await t.send('GET', '/rooms/public')).json()).rooms).toHaveLength(1)
  expect(await errorOf(await t.send('POST', '/rooms', { ...room, radiusM: 10, isPublic: true }, token))).toEqual([
    400,
    'bad_radius',
  ])
  await t.createRoom(token)
  await t.createRoom(token)
  expect(await errorOf(await t.send('POST', '/rooms', { ...room, isPublic: true }, token))).toEqual([
    403,
    'not_verified',
  ])
})

test('a host who loses the Genesis Token drops off the public list and spectate', async () => {
  const t = setup()
  const host = await t.user(true)
  const roomId = await t.createRoom(host.token, { isPublic: true })
  expect((await t.send('GET', `/rooms/${roomId}/public`)).status).toBe(200)
  await t.deps.db`update profiles set sgt_mint = null where id = ${host.id}`
  expect((await (await t.send('GET', '/rooms/public')).json()).rooms).toEqual([])
  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/public`))).toEqual([404, 'not_found'])
})

test('a radius of 49 or 501 gets 400 bad_radius; a bad name or center gets 400 bad_request', async () => {
  const t = setup()
  const { token } = await t.user()
  const room = { name: 'x', ...CENTER, radiusM: 50, isPublic: false }
  for (const radiusM of [49, 501, 50.5, '100'])
    expect(await errorOf(await t.send('POST', '/rooms', { ...room, radiusM }, token))).toEqual([400, 'bad_radius'])
  for (const patch of [{ name: ' ' }, { name: 'x'.repeat(61) }, { lat: 91 }, { lng: 'east' }, { isPublic: 1 }])
    expect(await errorOf(await t.send('POST', '/rooms', { ...room, ...patch }, token))).toEqual([400, 'bad_request'])
  expect((await t.send('POST', '/rooms', room)).status).toBe(401)
})

test('a host with 3 open rooms gets 403 forbidden on the fourth', async () => {
  const t = setup()
  const { token } = await t.user()
  for (let i = 0; i < 3; i++) await t.createRoom(token)
  expect(
    await errorOf(await t.send('POST', '/rooms', { name: 'x', ...CENTER, radiusM: 50, isPublic: false }, token)),
  ).toEqual([403, 'forbidden'])
})

test('three creates at the same time by a host with 2 open rooms: one passes, the cap of 3 holds', async () => {
  const t = setup()
  const host = await t.user()
  for (let i = 0; i < 2; i++) await t.createRoom(host.token)
  const body = { name: 'x', ...CENTER, radiusM: 50, isPublic: false }
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  let held = () => {}
  const holding = new Promise<void>((resolve) => (held = resolve))
  const holder = t.deps.db.begin(async (tx) => {
    await tx`lock table rooms in share row exclusive mode`
    held()
    await released
  })
  await holding
  const requests = Promise.all(Array.from({ length: 3 }, () => t.send('POST', '/rooms', body, host.token)))
  await Bun.sleep(200)
  release()
  await holder
  const responses = await requests
  expect(responses.map((response) => response.status).toSorted()).toEqual([200, 403, 403])
  const [{ n }] = await t.deps.db<{ n: number }[]>`
    select count(*)::int as n from rooms where host_profile_id = ${host.id} and closed_at is null`
  expect(n).toBe(3)
})

test('a join returns the room, the aggregates and the visible members, and saves the preset', async () => {
  const t = setup()
  const host = await t.user()
  const roomId = await t.createRoom(host.token)
  expect((await t.join(roomId, host.token)).status).toBe(200)
  const guest = await t.user()
  const response = await t.join(roomId, guest.token, { preset: 'open', meetPoint: '  near the stage  ' })
  expect(response.status).toBe(200)
  const body = await response.json()
  expect(body.room).toMatchObject({ id: roomId, ...CENTER, radiusM: 50, isPublic: false })
  expect(body.aggregates).toMatchObject({ memberCount: 2, ghostCount: 0 })
  expect(body.members.map((m: { address: string }) => m.address)).toEqual([host.address])
  expect((await (await t.send('GET', '/me', undefined, guest.token)).json()).profile.preset).toBe('open')
})

test('the join errors name the failed check', async () => {
  const t = setup()
  const { token } = await t.user()
  const roomId = await t.createRoom(token)
  expect(await errorOf(await t.join(roomId, token, { ...north(200), accuracyM: 10 }))).toEqual([403, 'outside_radius'])
  expect(await errorOf(await t.join(roomId, token, { mocked: true }))).toEqual([403, 'mocked_location'])
  expect(await errorOf(await t.join(roomId, token, { accuracyM: 150 }))).toEqual([403, 'coarse_location'])
  expect(await errorOf(await t.join('0'.repeat(32), token))).toEqual([404, 'not_found'])
  for (const patch of [{ preset: 'loud' }, { lat: 'x' }, { mocked: 'no' }, { meetPoint: 'x'.repeat(81) }])
    expect(await errorOf(await t.join(roomId, token, patch))).toEqual([400, 'bad_request'])
})

test('GET /rooms/public lists open public rooms with memberCount and never a private or closed room', async () => {
  const t = setup()
  const host = await t.user(true)
  const open = await t.createRoom(host.token, { isPublic: true })
  await t.createRoom(host.token)
  const closed = await t.createRoom(host.token, { isPublic: true })
  await t.join(open, (await t.user()).token)
  expect((await t.send('POST', `/rooms/${closed}/close`, undefined, host.token)).status).toBe(204)
  const { rooms } = await (await t.send('GET', '/rooms/public')).json()
  expect(rooms.map((room: { id: string; memberCount: number }) => [room.id, room.memberCount])).toEqual([[open, 1]])
})

test('a spectator sees the aggregates of a public room and nothing of a private one', async () => {
  const t = setup()
  const { token } = await t.user(true)
  const open = await t.createRoom(token, { isPublic: true })
  const hidden = await t.createRoom(token)
  const response = await t.send('GET', `/rooms/${open}/public`)
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ room: { id: open }, aggregates: { memberCount: 0 } })
  expect(await errorOf(await t.send('GET', `/rooms/${hidden}/public`))).toEqual([404, 'not_found'])
})

test('only the host closes a room; closing deletes the center and stops joins', async () => {
  const t = setup()
  const host = await t.user()
  const guest = await t.user()
  const roomId = await t.createRoom(host.token)
  expect(await errorOf(await t.send('POST', `/rooms/${roomId}/close`, undefined, guest.token))).toEqual([
    403,
    'forbidden',
  ])
  expect((await t.send('POST', `/rooms/${roomId}/close`, undefined, host.token)).status).toBe(204)
  expect((await t.send('POST', `/rooms/${roomId}/close`, undefined, host.token)).status).toBe(204)
  expect((await t.deps.db`select lat, lng, closed_at from rooms where id = ${roomId}`)[0]).toMatchObject({
    lat: null,
    lng: null,
  })
  expect(await errorOf(await t.join(roomId, guest.token))).toEqual([410, 'room_closed'])
})

test('the sweep closes a room after 12 hours and deletes its center', async () => {
  const t = setup()
  const { token } = await t.user()
  const roomId = await t.createRoom(token)
  t.state.clock += 12 * 3_600_000 - 1
  await t.sweep()
  expect((await t.deps.db`select closed_at from rooms where id = ${roomId}`)[0]).toEqual({ closed_at: null })
  t.state.clock += 1
  await t.sweep()
  expect((await t.deps.db`select lat, closed_at from rooms where id = ${roomId}`)[0]).toEqual({
    lat: null,
    closed_at: new Date(t.state.clock),
  })
})

test('member details: only for members of the same room, never for a ghost', async () => {
  const t = setup()
  const host = await t.user()
  const ghost = await t.user()
  const outsider = await t.user()
  const roomId = await t.createRoom(host.token)
  await t.join(roomId, host.token)
  await t.join(roomId, ghost.token, { preset: 'ghost' })
  expect(
    await errorOf(await t.send('GET', `/rooms/${roomId}/members/${host.address}`, undefined, outsider.token)),
  ).toEqual([403, 'forbidden'])
  expect(
    await errorOf(await t.send('GET', `/rooms/${roomId}/members/${ghost.address}`, undefined, host.token)),
  ).toEqual([404, 'not_found'])
  const shown = await t.send('GET', `/rooms/${roomId}/members/${host.address}`, undefined, ghost.token)
  expect(await shown.json()).toMatchObject({ address: host.address, preset: 'social', holdings: [], quotes: [] })
})

test('a join body, a pin position and the room ID never reach the log; the join body never reaches the database', async () => {
  const t = setup()
  const server = t.serve()
  const { token } = await t.user()
  const roomId = await t.createRoom(token)
  const lines: string[] = []
  const keep = (...parts: unknown[]) => void lines.push(parts.map((part) => String(part)).join(' '))
  const spies = [spyOn(console, 'log').mockImplementation(keep), spyOn(console, 'error').mockImplementation(keep)]
  const fix = { lat: -6.200012345, lng: 106.816654321, accuracyM: 12.3456, mocked: false, meetPoint: 'blue door' }
  await t.join(roomId, token, { ...fix, preset: 'open' })
  const socket = await connect(server, token)
  socket.say({ t: 'pos', roomId, lat: -6.200054321, lng: 106.816612345 })
  await t.join(roomId, token, { lat: 'bad' })
  await Bun.sleep(200)
  spies.forEach((spy) => spy.mockRestore())
  const logged = lines.join('\n')
  expect(logged).toContain('POST /rooms/:id/join 200')
  expect(logged).not.toContain(roomId)
  expect(logged).not.toContain('6.200054321')
  const stored = JSON.stringify(
    await Promise.all(['profiles', 'rooms', 'sessions'].map((table) => t.deps.db.unsafe(`select * from ${table}`))),
  )
  for (const secret of ['6.200012345', '106.816654321', '12.3456', 'blue door']) {
    expect(logged).not.toContain(secret)
    expect(stored).not.toContain(secret)
  }
})

test('a WebSocket without a live session gets 401', async () => {
  const t = setup()
  const server = t.serve()
  for (const query of ['', '?token=nope'])
    expect((await fetch(`http://${server}/ws${query}`, { headers: { upgrade: 'websocket' } })).status).toBe(401)
})

test('hb from a profile that is not a member gets removed with reason timeout', async () => {
  const t = setup()
  const server = t.serve()
  const { token } = await t.user()
  const socket = await connect(server, token)
  socket.say({ t: 'hb', roomId: 'f'.repeat(32), inside: true })
  expect(await socket.until((m) => m.t === 'removed')).toEqual({
    t: 'removed',
    roomId: 'f'.repeat(32),
    reason: 'timeout',
  })
})

test('a join, a leave and an inside:false heartbeat each send the room update to the others', async () => {
  const t = setup()
  const server = t.serve()
  const host = await t.user()
  const guest = await t.user()
  const roomId = await t.createRoom(host.token)
  await t.join(roomId, host.token)
  const hostSocket = await connect(server, host.token)
  const guestSocket = await connect(server, guest.token)
  await t.join(roomId, guest.token)
  const update = await hostSocket.until((m) => m.t === 'room' && m.aggregates.memberCount === 2)
  expect(update.t === 'room' && update.members.map((m) => m.address)).toEqual([guest.address])
  guestSocket.say({ t: 'hb', roomId, inside: false })
  expect(await guestSocket.until((m) => m.t === 'removed')).toEqual({ t: 'removed', roomId, reason: 'outside' })
  await hostSocket.until((m) => m.t === 'room' && m.aggregates.memberCount === 1)
  await t.join(roomId, guest.token)
  await hostSocket.until((m) => m.t === 'room' && m.aggregates.memberCount === 2)
  hostSocket.inbox.length = 0
  expect((await t.send('POST', `/rooms/${roomId}/leave`, undefined, guest.token)).status).toBe(204)
  await hostSocket.until((m) => m.t === 'room' && m.aggregates.memberCount === 1)
})

test('silence for 5 minutes removes a member with reason timeout', async () => {
  const t = setup()
  const server = t.serve()
  const { token } = await t.user()
  const roomId = await t.createRoom(token)
  await t.join(roomId, token)
  const socket = await connect(server, token)
  t.state.clock += 300_001
  await t.sweep()
  expect(await socket.until((m) => m.t === 'removed')).toEqual({ t: 'removed', roomId, reason: 'timeout' })
})

test('an HTTP heartbeat keeps a member in, says when it is out, and removes it on inside:false', async () => {
  const t = setup()
  const { token } = await t.user()
  const roomId = await t.createRoom(token)
  const beat = async (inside: unknown) => {
    const response = await t.send('POST', `/rooms/${roomId}/heartbeat`, { inside }, token)
    return [response.status, await response.json()]
  }
  expect(await beat(true)).toEqual([200, { removed: 'timeout' }])
  await t.join(roomId, token)
  t.state.clock += 240_000
  expect(await beat(true)).toEqual([200, { removed: null }])
  t.state.clock += 240_000
  await t.sweep()
  expect(t.deps.live.count(roomId)).toBe(1)
  expect(await beat(false)).toEqual([200, { removed: 'outside' }])
  expect(t.deps.live.count(roomId)).toBe(0)
  expect(await beat('yes')).toEqual([400, expect.objectContaining({ error: 'bad_request' })])
  expect((await t.send('POST', `/rooms/${roomId}/heartbeat`, { inside: true })).status).toBe(401)
})

test('closing a room sends removed closed to every member', async () => {
  const t = setup()
  const server = t.serve()
  const host = await t.user()
  const guest = await t.user()
  const roomId = await t.createRoom(host.token)
  await t.join(roomId, guest.token)
  const socket = await connect(server, guest.token)
  await t.send('POST', `/rooms/${roomId}/close`, undefined, host.token)
  expect(await socket.until((m) => m.t === 'removed')).toEqual({ t: 'removed', roomId, reason: 'closed' })
})

test('a live pin goes only to verified members, only from inside the room, at most every 5 s, never from a non-member', async () => {
  const t = setup()
  const server = t.serve()
  const pinner = await t.user()
  const verified = await t.user(true)
  const unverified = await t.user()
  const roomId = await t.createRoom(pinner.token)
  await t.join(roomId, pinner.token, { preset: 'open' })
  await t.join(roomId, verified.token)
  await t.join(roomId, unverified.token)
  const pinnerSocket = await connect(server, pinner.token)
  const verifiedSocket = await connect(server, verified.token)
  const unverifiedSocket = await connect(server, unverified.token)
  pinnerSocket.say({ t: 'pos', roomId, ...north(30) })
  const pin = await verifiedSocket.until((m) => m.t === 'pin')
  expect(pin).toMatchObject({ t: 'pin', address: pinner.address })
  expect(pin.t === 'pin' && Math.round(pin.dyM)).toBe(30)
  await verifiedSocket.until((m) => m.t === 'room' && m.members.some((member) => member.pinOn === true))
  await unverifiedSocket.none((m) => m.t === 'pin')
  verifiedSocket.inbox.length = 0
  pinnerSocket.say({ t: 'pos', roomId, ...north(20) })
  await verifiedSocket.none((m) => m.t === 'pin')
  t.state.clock += 5_000
  pinnerSocket.say({ t: 'pos', roomId, ...north(25) })
  const next = await verifiedSocket.until((m) => m.t === 'pin')
  expect(next.t === 'pin' && Math.round(next.dyM)).toBe(25)
  verifiedSocket.inbox.length = 0
  t.state.clock += 5_000
  pinnerSocket.say({ t: 'pos', roomId, ...north(400) })
  unverifiedSocket.say({ t: 'pos', roomId: '0'.repeat(32), ...north(10) })
  await verifiedSocket.none((m) => m.t === 'pin')
})

test('a Social member cannot send a pin', async () => {
  const t = setup()
  const server = t.serve()
  const social = await t.user()
  const verified = await t.user(true)
  const roomId = await t.createRoom(social.token)
  await t.join(roomId, social.token)
  await t.join(roomId, verified.token)
  const socialSocket = await connect(server, social.token)
  const verifiedSocket = await connect(server, verified.token)
  socialSocket.say({ t: 'pos', roomId, ...north(10) })
  await verifiedSocket.none((m) => m.t === 'pin')
})

test('a privacy change while in a room updates what the others see', async () => {
  const t = setup()
  const server = t.serve()
  const host = await t.user()
  const guest = await t.user()
  const roomId = await t.createRoom(host.token)
  await t.join(roomId, host.token)
  await t.join(roomId, guest.token)
  const hostSocket = await connect(server, host.token)
  const update = { preset: 'ghost', toggles: {}, autoApprove: false, hiddenTokens: [] }
  expect((await t.send('PUT', '/me/privacy', update, guest.token)).status).toBe(200)
  const room = await hostSocket.until((m) => m.t === 'room' && m.aggregates.ghostCount === 1)
  expect(room.t === 'room' && room.members).toEqual([])
})

const lastRoom = (inbox: WsServerMessage[]) => inbox.filter((m) => m.t === 'room').at(-1)

test('a socket that opens after the join gets the current room at once', async () => {
  const t = setup()
  const server = t.serve()
  const host = await t.user()
  const guest = await t.user()
  const roomId = await t.createRoom(host.token)
  await t.join(roomId, host.token)
  await t.join(roomId, guest.token)
  await Bun.sleep(200)
  const socket = await connect(server, host.token)
  const room = await socket.until((m) => m.t === 'room', 50)
  expect(room.t === 'room' && [room.aggregates.memberCount, room.members.map((m) => m.address)]).toEqual([
    2,
    [guest.address],
  ])
})

test('a burst of joins reaches an open socket as a few room updates, not one per join', async () => {
  const t = setup()
  const server = t.serve()
  const host = await t.user()
  const roomId = await t.createRoom(host.token)
  await t.join(roomId, host.token)
  const socket = await connect(server, host.token)
  await socket.until((m) => m.t === 'room')
  socket.inbox.length = 0
  for (let i = 0; i < 6; i++) await t.join(roomId, (await t.user()).token)
  await socket.until((m) => m.t === 'room' && m.aggregates.memberCount === 7)
  await Bun.sleep(200)
  expect(socket.inbox.filter((m) => m.t === 'room').length).toBeLessThanOrEqual(2)
})

test('switching the pin off ends pinOn; switching it on again starts with no pin', async () => {
  const t = setup()
  const server = t.serve()
  const pinner = await t.user()
  const viewer = await t.user(true)
  const roomId = await t.createRoom(pinner.token)
  await t.join(roomId, pinner.token, { preset: 'open' })
  await t.join(roomId, viewer.token)
  const pinnerSocket = await connect(server, pinner.token)
  const viewerSocket = await connect(server, viewer.token)
  pinnerSocket.say({ t: 'pos', roomId, ...north(10) })
  await viewerSocket.until((m) => m.t === 'room' && m.members[0]?.pinOn === true)
  const privacy = (pin: boolean) => ({ preset: 'open', toggles: { pin }, autoApprove: false, hiddenTokens: [] })
  await t.send('PUT', '/me/privacy', privacy(false), pinner.token)
  await viewerSocket.until((m) => m.t === 'room' && m.members[0] !== undefined && !('pinOn' in m.members[0]))
  viewerSocket.inbox.length = 0
  t.state.clock += 5_000
  pinnerSocket.say({ t: 'pos', roomId, ...north(10) })
  await viewerSocket.none((m) => m.t === 'pin')
  await t.send('PUT', '/me/privacy', privacy(true), pinner.token)
  await viewerSocket.until((m) => m.t === 'room' && m.members[0]?.pinOn === false)
})

test('a block in the database hides the pair from each other in room updates and stops the pin', async () => {
  const t = setup()
  const server = t.serve()
  const pinner = await t.user()
  const blocker = await t.user(true)
  await t.deps.db`insert into blocks (blocker_profile_id, blocked_address, created_at)
                  values (${blocker.id}, ${pinner.address}, 'now')`
  const roomId = await t.createRoom(pinner.token)
  await t.join(roomId, pinner.token, { preset: 'open' })
  await t.join(roomId, blocker.token)
  const pinnerSocket = await connect(server, pinner.token)
  const blockerSocket = await connect(server, blocker.token)
  await Bun.sleep(200)
  const blockerView = lastRoom(blockerSocket.inbox)
  const pinnerView = lastRoom(pinnerSocket.inbox)
  expect(blockerView?.t === 'room' && [blockerView.aggregates.memberCount, blockerView.members]).toEqual([2, []])
  expect(pinnerView?.t === 'room' && pinnerView.members).toEqual([])
  pinnerSocket.say({ t: 'pos', roomId, ...north(10) })
  await blockerSocket.none((m) => m.t === 'pin')
})

test('malformed frames are dropped and the socket stays open', async () => {
  const t = setup()
  const server = t.serve()
  const socket = await connect(server, (await t.user()).token)
  socket.ws.send('not json')
  for (const frame of [
    { t: 'x', roomId: 'r' },
    { t: 'pos', roomId: 'r', lat: 'a', lng: 1 },
    { t: 'hb', roomId: 1 },
  ])
    socket.say(frame)
  socket.say({ t: 'hb', roomId: 'r', inside: true })
  expect(await socket.until((m) => m.t === 'removed')).toEqual({ t: 'removed', roomId: 'r', reason: 'timeout' })
  expect(socket.inbox).toHaveLength(1)
})

test('a fourth socket of one profile closes the oldest with code replaced', async () => {
  const t = setup()
  const server = t.serve()
  const { token } = await t.user()
  const sockets = [await connect(server, token), await connect(server, token), await connect(server, token)]
  await connect(server, token)
  expect(await sockets[0]!.closed).toBe(WS_CLOSE.replaced)
  expect(sockets[1]!.ws.readyState).toBe(WebSocket.OPEN)
})

test('more than 20 messages in one second close the socket with code rateLimited', async () => {
  const t = setup()
  const server = t.serve()
  const socket = await connect(server, (await t.user()).token)
  for (let i = 0; i < 21; i++) socket.say({ t: 'hb', roomId: 'r', inside: true })
  expect(await socket.closed).toBe(WS_CLOSE.rateLimited)
})

test('a socket closes with code sessionExpired on its first message after the session ends', async () => {
  const t = setup()
  const server = t.serve()
  const socket = await connect(server, (await t.user()).token)
  t.state.clock += 24 * 3_600_000
  socket.say({ t: 'hb', roomId: 'r', inside: true })
  expect(await socket.closed).toBe(WS_CLOSE.sessionExpired)
})

/**
 * Every wallet holds 100 USD of one token, BONK unless `held` says otherwise, bought at 0.9 USD for a price of 1 USD: 10 USD
 * unrealized PnL. The trade scan gets 429.
 */
const holderFetch =
  (held = { address: 'bonkmint', symbol: 'BONK' }) =>
  async (input: string | URL | Request) => {
    const path = new URL(String(input)).pathname
    if (path.endsWith('/balances'))
      return Response.json({
        data: { attributes: { total_value_usd: '100', balances: [{ ...held, value_usd: '100', price_usd: '1' }] } },
      })
    if (path.endsWith('/pnl'))
      return Response.json({
        data: {
          attributes: {
            token_stats: [
              { address: held.address, total_buy_count: 1, total_sell_count: 0, average_buy_price_usd: '0.9' },
            ],
          },
        },
      })
    if (path.endsWith('/info')) return Response.json({ data: { attributes: { categories: ['Meme'] } } })
    return new Response('slow down', { status: 429 })
  }
const holders = (held?: { address: string; symbol: string }) =>
  createCoinGecko({ apiKey: 'test-key', fetch: holderFetch(held) })
/** `holders`, and CoinGecko also answers the quotes: every token costs 1 USD and has a logo. */
const holdersWithLogos = () =>
  createCoinGecko({
    apiKey: 'test-key',
    fetch: async (input) => {
      const path = new URL(String(input)).pathname
      const mints = decodeURIComponent(path.split('/').pop()!).split(',')
      if (path.includes('/token_price/'))
        return Response.json({
          data: { attributes: { token_prices: Object.fromEntries(mints.map((m) => [m, '1'])) } },
        })
      if (path.includes('/tokens/multi/'))
        return Response.json({
          data: mints.map((address) => ({
            attributes: { address, symbol: 'bonk', image_url: `https://img.test/${address}` },
          })),
        })
      return holderFetch()(input)
    },
  })

test('a join starts the wallet scan; a 429 gives partial metrics and the join still returns 200', async () => {
  const t = setup(holders())
  const host = await t.user()
  const roomId = await t.createRoom(host.token)
  expect((await t.join(roomId, host.token)).status).toBe(200)
  await t.deps.metrics.load(host.address)
  const me = await (await t.send('GET', '/me', undefined, host.token)).json()
  expect(me.metricsStatus).toBe('partial')
  const guest = await t.user()
  await t.join(roomId, guest.token)
  await t.deps.metrics.load(guest.address)
  expect(t.deps.live.view(roomId, guest.id, host.address).member?.holdings).toEqual([
    {
      token: 'bonkmint',
      symbol: 'BONK',
      portfolioPct: 100,
      holdDays: null,
      tier: 'rock',
      drawdown: null,
      vsEntry: 1.111,
      dipBuyer: false,
      neverSold: true,
    },
  ])
})

test('holdings numbers change only on the sweep tick; the counts change at once; a privacy change keeps the metrics', async () => {
  const t = setup(holders())
  const users = [await t.user(), await t.user(), await t.user(), await t.user()]
  const roomId = await t.createRoom(users[0]!.token)
  for (const user of users.slice(0, 3)) {
    await t.join(roomId, user.token)
    await t.deps.metrics.load(user.address)
  }
  expect(t.deps.live.aggregates(roomId)).toMatchObject({ memberCount: 3, sharedBag: [], roomPnlPct: null })
  t.deps.live.setFearGreed(12)
  await t.sweep()
  const ticked = t.deps.live.aggregates(roomId)
  expect(ticked.sharedBag).toEqual([
    { token: 'bonkmint', symbol: 'BONK', holders: 3, avgHoldDays: null, tiers: { rock: 3 }, dipBuyers: 0 },
  ])
  expect(ticked.roomPnlPct).toBe(11.1)
  expect(ticked.fearGreed).toBe(12)
  await t.join(roomId, users[3]!.token)
  await t.deps.metrics.load(users[3]!.address)
  expect(t.deps.live.aggregates(roomId)).toMatchObject({ memberCount: 4, sharedBag: [{ holders: 3 }] })
  const privacy = { preset: 'social', toggles: {}, autoApprove: false, hiddenTokens: [] }
  expect((await t.send('PUT', '/me/privacy', privacy, users[3]!.token)).status).toBe(200)
  await t.sweep()
  expect(t.deps.live.aggregates(roomId).sharedBag).toMatchObject([{ holders: 4 }])
})

test('the room list and the map carry the #1 Shared Bag token with its logo; a Ghost takes it below 3 holders', async () => {
  const t = setup(holdersWithLogos())
  const host = await t.user(true)
  const users = [host, await t.user(), await t.user()]
  const roomId = await t.createRoom(host.token, { isPublic: true })
  for (const user of users) {
    await t.join(roomId, user.token)
    await t.deps.metrics.load(user.address)
  }
  const bbox = `?bbox=${CENTER.lng - 1},${CENTER.lat - 1},${CENTER.lng + 1},${CENTER.lat + 1}`
  const tops = async () =>
    Promise.all(
      ['/rooms/public', `/rooms/public${bbox}`].map(
        async (path) => (await (await t.send('GET', path)).json()).rooms[0].topToken,
      ),
    )
  expect(await tops()).toEqual([null, null])
  await t.sweep()
  const bonk = { mint: 'bonkmint', symbol: 'BONK', imageUrl: 'https://img.test/bonkmint' }
  expect(await tops()).toEqual([bonk, bonk])
  const quote = { token: 'bonkmint', symbol: 'BONK', imageUrl: bonk.imageUrl, priceUsd: 1, change24hPct: null }
  expect((await (await t.send('GET', `/rooms/${roomId}/public`)).json()).quotes).toEqual([quote])
  // A member who sees no card still gets the logos of the Shared Bag.
  for (const user of users.slice(1))
    expect((await t.send('POST', '/blocks', { address: user.address }, host.token)).status).toBe(204)
  expect((await (await t.send('GET', `/rooms/${roomId}/quotes`, undefined, host.token)).json()).quotes).toEqual([quote])
  const ghost = { preset: 'ghost', toggles: {}, autoApprove: false, hiddenTokens: [] }
  expect((await t.send('PUT', '/me/privacy', ghost, users[2]!.token)).status).toBe(200)
  await t.sweep()
  expect(await tops()).toEqual([null, null])
})

test('GET /rooms/:id/quotes gives the logos of the tokens the cards show the caller, never a Ghost card', async () => {
  const t = setup(holdersWithLogos())
  const [host, guest, outsider] = [await t.user(), await t.user(), await t.user()]
  const roomId = await t.createRoom(host.token)
  for (const user of [host, guest]) {
    await t.join(roomId, user.token)
    await t.deps.metrics.load(user.address)
  }
  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/quotes`, undefined, outsider.token))).toEqual([
    403,
    'forbidden',
  ])
  const quotes = async () =>
    (await (await t.send('GET', `/rooms/${roomId}/quotes`, undefined, guest.token)).json()).quotes
  expect(await quotes()).toEqual([
    { token: 'bonkmint', symbol: 'BONK', imageUrl: 'https://img.test/bonkmint', priceUsd: 1, change24hPct: null },
  ])
  const ghost = { preset: 'ghost', toggles: {}, autoApprove: false, hiddenTokens: [] }
  expect((await t.send('PUT', '/me/privacy', ghost, host.token)).status).toBe(200)
  expect(await quotes()).toEqual([])
})

test('no room message changes both the counts and the holdings numbers, even when a join waits at the tick', async () => {
  const t = setup(holders())
  const users = [await t.user(), await t.user(), await t.user(), await t.user()]
  const roomId = await t.createRoom(users[0]!.token)
  for (const user of users.slice(0, 3)) {
    await t.join(roomId, user.token)
    await t.deps.metrics.load(user.address)
  }
  const viewer = await connect(t.serve(), users[0]!.token)
  await t.sweep()
  await viewer.until((message) => message.t === 'room' && message.aggregates.sharedBag.length === 1)
  await t.join(roomId, users[3]!.token)
  await t.deps.metrics.load(users[3]!.address)
  await t.sweep()
  await viewer.until((message) => message.t === 'room' && message.aggregates.sharedBag[0]?.holders === 4)
  const rooms = viewer.inbox.flatMap((message) => (message.t === 'room' ? [message.aggregates] : []))
  const numbers = ({ sharedBag, roomPnlPct }: Aggregates) => JSON.stringify([sharedBag, roomPnlPct])
  const both = rooms.filter(
    (now, i) => i > 0 && now.memberCount !== rooms[i - 1]!.memberCount && numbers(now) !== numbers(rooms[i - 1]!),
  )
  expect(both).toEqual([])
  expect(rooms.at(-2)).toMatchObject({ memberCount: 4, sharedBag: [{ holders: 3 }] })
})

test('3 members who join a room that emptied never see the numbers of the members who left', async () => {
  const t = setup(holders())
  const users = []
  for (let i = 0; i < 6; i++) users.push(await t.user())
  const roomId = await t.createRoom(users[0]!.token)
  for (const user of users.slice(0, 3)) {
    await t.join(roomId, user.token)
    await t.deps.metrics.load(user.address)
  }
  await t.sweep()
  expect(t.deps.live.aggregates(roomId).sharedBag).toHaveLength(1)
  for (const user of users.slice(0, 3)) t.deps.live.leave(roomId, user.id)
  await t.join(roomId, users[3]!.token)
  await t.join(roomId, users[4]!.token)
  const joined = await (await t.join(roomId, users[5]!.token)).json()
  expect(joined.aggregates).toMatchObject({ memberCount: 3, sharedBag: [], roomPnlPct: null })
})

test('My card after the metrics expire updates the holdings that the room sees', async () => {
  const held = { address: 'bonkmint', symbol: 'BONK' }
  const t = setup(holders(held))
  const [host, guest] = [await t.user(), await t.user()]
  const roomId = await t.createRoom(host.token)
  await t.join(roomId, host.token)
  await t.join(roomId, guest.token)
  await t.deps.metrics.load(host.address)
  await t.deps.tasks.settle()
  const seen = () => t.deps.live.view(roomId, guest.id, host.address).member?.holdings.map((holding) => holding.token)
  expect(seen()).toEqual(['bonkmint'])
  Object.assign(held, { address: 'wifmint', symbol: 'WIF' })
  t.state.clock += 61_000
  expect((await (await t.send('GET', '/me/card', undefined, host.token)).json()).metricsStatus).toBe('pending')
  await t.deps.metrics.load(host.address)
  await t.deps.tasks.settle()
  expect(seen()).toEqual(['wifmint'])
})

/** Inserts open public rooms for a host, `step` ms apart, at `lng`; returns their IDs oldest first. */
async function seedRooms(t: ReturnType<typeof setup>, hostId: string, count: number, lng = CENTER.lng, step = 1000) {
  const ids: string[] = []
  for (let i = 0; i < count; i++) {
    const id = `room-${String(i).padStart(4, '0')}`
    await t.deps.db`
      insert into rooms (id, host_profile_id, name, lat, lng, radius_m, is_public, created_at, closes_at)
      values (${id}, ${hostId}, ${id}, ${CENTER.lat}, ${lng}, 50, true, ${new Date(START + i * step).toISOString()},
              ${new Date(START + 3_600_000).toISOString()})`
    ids.push(id)
  }
  return ids
}

const idsOf = (body: { rooms: { id: string }[] }) => body.rooms.map((room) => room.id)

test('GET /rooms/public?bbox returns only the rooms whose center is inside the box, newest first', async () => {
  const t = setup()
  const host = await t.user(true)
  const near = await t.createRoom(host.token, { isPublic: true })
  t.state.clock += 1000
  const far = await t.createRoom(host.token, { isPublic: true, lng: 107.5 })
  t.state.clock += 1000
  const near2 = await t.createRoom(host.token, { isPublic: true, lat: -6.19 })
  const body = await (await t.send('GET', '/rooms/public?bbox=106.7,-6.3,106.9,-6.1')).json()
  expect(idsOf(body)).toEqual([near2, near])
  expect(body.truncated).toBe(false)
  expect(idsOf(await (await t.send('GET', '/rooms/public?bbox=107.4,-6.3,107.6,-6.1')).json())).toEqual([far])
})

test('a bad bbox gets 400 bad_request', async () => {
  const t = setup()
  for (const bbox of [
    '',
    '1,2,3',
    '1,2,3,4,5',
    'a,b,c,d',
    '1,2,3,',
    '0,0,Infinity,5',
    '0,-91,1,0',
    '0,0,1,91',
    '-181,0,1,1',
    '0,0,181,1',
    '5,0,1,1',
    '0,5,1,1',
    '1,1,1,2',
    '170,0,-170,1',
  ])
    expect(await errorOf(await t.send('GET', `/rooms/public?bbox=${bbox}`))).toEqual([400, 'bad_request'])
})

test('a bbox with more than 200 rooms returns 200 and truncated', async () => {
  const t = setup()
  await seedRooms(t, (await t.user(true)).id, 201)
  const full = await (await t.send('GET', '/rooms/public?bbox=106,-7,107,-6')).json()
  expect(full.rooms).toHaveLength(200)
  expect(full.truncated).toBe(true)
  expect(full.rooms[0].id).toBe('room-0200')
})

test('the feed pages newest first with a keyset cursor: no duplicates, nextCursor null at the end', async () => {
  const t = setup()
  const ids = await seedRooms(t, (await t.user(true)).id, 5)
  const seen: string[] = []
  let cursor: string | null = null
  const sizes: number[] = []
  do {
    const body: { rooms: { id: string }[]; nextCursor: string | null } = await (
      await t.send('GET', `/rooms/public?limit=2${cursor ? `&cursor=${cursor}` : ''}`)
    ).json()
    sizes.push(body.rooms.length)
    seen.push(...idsOf(body))
    cursor = body.nextCursor
  } while (cursor)
  expect(sizes).toEqual([2, 2, 1])
  expect(seen).toEqual([...ids].reverse())
})

test('the feed breaks a created_at tie by id', async () => {
  const t = setup()
  const ids = await seedRooms(t, (await t.user(true)).id, 4, CENTER.lng, 0)
  const first = await (await t.send('GET', '/rooms/public?limit=2')).json()
  const second = await (await t.send('GET', `/rooms/public?limit=2&cursor=${first.nextCursor}`)).json()
  expect([...idsOf(first), ...idsOf(second)]).toEqual([...ids].reverse())
  expect(second.nextCursor).toBeNull()
})

test('a room created after page 1 does not shift page 2', async () => {
  const t = setup()
  const ids = await seedRooms(t, (await t.user(true)).id, 5)
  const first = await (await t.send('GET', '/rooms/public?limit=2')).json()
  t.state.clock = START + 10_000
  const fresh = await t.createRoom((await t.user(true)).token, { isPublic: true })
  const second = await (await t.send('GET', `/rooms/public?limit=2&cursor=${first.nextCursor}`)).json()
  expect(idsOf(second)).toEqual([ids[2], ids[1]])
  expect(idsOf(second)).not.toContain(fresh)
  expect(idsOf(await (await t.send('GET', '/rooms/public?limit=1')).json())).toEqual([fresh])
})

test('the feed limit defaults to 20 and is clamped to 1..50, and a bad cursor gets 400', async () => {
  const t = setup()
  await seedRooms(t, (await t.user(true)).id, 55)
  const count = async (query: string) => (await (await t.send('GET', `/rooms/public${query}`)).json()).rooms.length
  expect([
    await count(''),
    await count('?limit=0'),
    await count('?limit=999'),
    await count('?limit=abc'),
    await count('?limit='),
  ]).toEqual([20, 1, 50, 20, 20])
  const good = Buffer.from('2026-12-09T10:00:00.000Z|room-0001').toString('base64url')
  expect((await t.send('GET', `/rooms/public?cursor=${good}`)).status).toBe(200)
  for (const cursor of [
    '',
    '!!!',
    'bm9waXBl',
    Buffer.from('x|y').toString('base64url'),
    Buffer.from('2026-12-09T10:00:00.000Z').toString('base64url'),
  ])
    expect(await errorOf(await t.send('GET', `/rooms/public?cursor=${cursor}`))).toEqual([400, 'bad_request'])
})

test('a room whose host has no Genesis Token is in neither the map nor the feed', async () => {
  const t = setup()
  const plain = await t.user()
  await seedRooms(t, plain.id, 2)
  const listed = await t.createRoom((await t.user(true)).token, { isPublic: true })
  expect(idsOf(await (await t.send('GET', '/rooms/public')).json())).toEqual([listed])
  expect(idsOf(await (await t.send('GET', '/rooms/public?bbox=106,-7,107,-6')).json())).toEqual([listed])
})

test('a cursor from a room that has since closed still pages correctly', async () => {
  const t = setup()
  const ids = await seedRooms(t, (await t.user(true)).id, 4)
  const first = await (await t.send('GET', '/rooms/public?limit=2')).json()
  await t.deps.db`update rooms set closed_at = 'now', lat = null, lng = null where id = ${ids[2]!}`
  const second = await (await t.send('GET', `/rooms/public?limit=2&cursor=${first.nextCursor}`)).json()
  expect(idsOf(second)).toEqual([ids[1], ids[0]])
  expect(second.nextCursor).toBeNull()
})

test('a private room records a snapshot too, and spectate still answers 404 for it', async () => {
  const t = setup()
  const host = await t.user(true)
  const roomId = await t.createRoom(host.token)
  for (const who of [host, await t.user(), await t.user()]) await t.join(roomId, who.token)
  await t.sweep()
  await t.deps.tasks.settle()
  expect((await t.deps.db`select count(*)::int as n from room_snapshots where room_id = ${roomId}`)[0]).toEqual({
    n: 1,
  })
  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/public`))).toEqual([404, 'not_found'])
})

test('a join keeps one visit per room, with the first join time and the last preset; a privacy change sets the preset', async () => {
  const t = setup()
  const a = await t.user()
  const roomId = await t.createRoom(a.token)
  const visit = () => t.deps.db`select * from room_visits where profile_id = ${a.id}`
  await t.join(roomId, a.token, { preset: 'social' })
  t.state.clock += 60_000
  await t.join(roomId, a.token, { preset: 'open' })
  expect([...(await visit())]).toEqual([
    { profile_id: a.id, room_id: roomId, first_joined_at: new Date('2026-12-09T10:00:00.000Z'), last_preset: 'open' },
  ])
  const body = { preset: 'ghost', toggles: {}, autoApprove: false, hiddenTokens: [] }
  expect((await t.send('PUT', '/me/privacy', body, a.token)).status).toBe(200)
  expect([...(await visit())]).toMatchObject([{ last_preset: 'ghost' }])
})
