import { getAddressDecoder } from '@solana/kit'
import {
  DM_LIMITS,
  type DmHistoryResponse,
  type DmInboxResponse,
  type DmMessage,
  type FeedActor,
  type NetworkResponse,
  WS_CLOSE,
  type WsServerMessage,
} from '@tailseek/sdk'
import { afterEach, expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import type { Tx } from '../db'
import { loadEnv } from '../env'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-10T10:00:00Z')

type User = { id: string; address: string; token: string; actor: FeedActor }

/** Counts the users of the whole file, so two setups in one test on the one database never make the same ID. */
let users = 0

/**
 * A fresh app with one room. `user` inserts a profile with an ID that sorts in the order of creation, so the first
 * user is the low side of a thread, unless the test gives the ID. `shake` inserts a handshake row in the room, `block`
 * a block. The hub records every message it sends, and `later` keeps its runs in `timers` until the test runs them.
 * `hold` opens a write that runs `run` and keeps the write lock until `release()`, so a test can commit a change while
 * a request waits for the lock.
 */
async function setup({ demoCrew = false } = {}) {
  const state = { clock: START }
  const timers: { run: () => Promise<void>; ms: number }[] = []
  const pushes: { to: string; from: { address: string; skrName: string | null } }[] = []
  const deps = makeDeps({
    now: () => state.clock,
    later: (run, ms) => void timers.push({ run, ms }),
    push: {
      dm: (to, from) => void pushes.push({ to, from }),
      wave() {},
      waveApproved() {},
      waveAccepted() {},
      handshake() {},
    },
    env: loadEnv({
      COINGECKO_API_KEY: 'test-key',
      PUBLIC_BASE_URL: 'https://api.tailseek.test',
      DATABASE_URL: 'postgres://unused/tailseek_test',
      DEMO_CREW: demoCrew ? '1' : undefined,
    }),
  })
  const sent: { profileId: string; message: WsServerMessage }[] = []
  const hubSend = deps.hub.send
  deps.hub.send = (profileId, message) => {
    sent.push({ profileId, message })
    hubSend(profileId, message)
  }
  const app = createApp(deps)
  await deps.db`
    insert into rooms (id, host_profile_id, name, radius_m, is_public, created_at, closes_at)
    values ('room', 'h', 'Room', 50, true, 'now', '9999-01-01T00:00:00.000Z') on conflict do nothing`
  const headers = (token: string) => ({
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    'x-forwarded-for': '2.2.2.2',
  })
  const call = (method: string, path: string, token: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: headers(token),
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
  const user = async (
    patch: { id?: string; skrName?: string; verified?: boolean; demo?: boolean } = {},
  ): Promise<User> => {
    const id = patch.id ?? `p${String(++users).padStart(4, '0')}`
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    await deps.db`
      insert into profiles (id, address, sgt_mint, skr_name, demo, created_at)
      values (${id}, ${address}, ${patch.verified ? `mint-${id}` : null}, ${patch.skrName ?? null}, ${!!patch.demo}, 'now')`
    const actor = { address, skrName: patch.skrName ?? null, verified: !!patch.verified, demo: !!patch.demo }
    return { id, address, token: await createSession(deps.db, id, START), actor }
  }
  const shake = async (a: User, b: User, status = 'complete', roomId = 'room') => {
    const id = crypto.randomUUID()
    await deps.db`
      insert into handshakes (id, wave_id, room_id, profile_a, profile_b, salt, memo, signature_a, signature_b, status, created_at)
      values (${id}, ${id}, ${roomId}, ${a.id}, ${b.id}, 's', 'm', ${`sig-a-${id}`}, ${`sig-b-${id}`}, ${status}, 'now')`
  }
  const block = async (blocker: User, target: User) => {
    await deps.db`
      insert into blocks (blocker_profile_id, blocked_address, created_at) values (${blocker.id}, ${target.address}, 'now')`
  }
  const hold = (run: (tx: Tx) => Promise<unknown>) => {
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const done = deps.write(async (tx) => {
      await run(tx)
      await gate
    })
    return { done, release }
  }
  let clientIds = 0
  const send = (from: User, to: User, text: string, clientId = `c${++clientIds}`) =>
    call('POST', `/dm/${to.address}`, from.token, { text, clientId })
  const sendOk = async (from: User, to: User, text: string) => {
    const response = await send(from, to, text)
    expect(response.status).toBe(201)
    return ((await response.json()) as { message: DmMessage }).message
  }
  const history = async (who: User, peer: User, before?: number | string) =>
    (await (
      await call('GET', `/dm/${peer.address}${before === undefined ? '' : `?before=${before}`}`, who.token)
    ).json()) as DmHistoryResponse
  const inbox = async (who: User) => ((await (await call('GET', '/dm', who.token)).json()) as DmInboxResponse).threads
  const read = (who: User, peer: User, upTo: unknown) => call('PUT', `/dm/${peer.address}/read`, who.token, { upTo })
  const count = async (table: string) =>
    (await deps.db<{ n: number }[]>`select count(*)::int as n from ${deps.db(table)}`)[0]!.n
  const dms = (who: User) =>
    sent.filter(({ profileId, message }) => profileId === who.id && message.t === 'dm').map(({ message }) => message)
  const reads = (who: User) =>
    sent
      .filter(({ profileId, message }) => profileId === who.id && message.t === 'dm_read')
      .map(({ message }) => message)
  /** A request with a content-length whose body arrives only after `release()`, as from a slow phone. */
  const held = (method: 'POST' | 'PUT', path: string, body: unknown, token: string) => {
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
      headers: { ...headers(token), 'content-length': String(bytes.length) },
      body: stream,
      duplex: 'half',
    } as RequestInit)
    return { response, release }
  }
  const serve = () => {
    const server = Bun.serve({ port: 0, fetch: app.fetch, websocket: deps.hub.websocket })
    servers.push(server)
    return server.url.host
  }
  return {
    state,
    deps,
    timers,
    sent,
    pushes,
    call,
    user,
    shake,
    block,
    send,
    sendOk,
    history,
    inbox,
    read,
    count,
    dms,
    reads,
    held,
    hold,
    serve,
  }
}

const servers: { stop(force?: boolean): void }[] = []
afterEach(() => servers.splice(0).forEach((server) => server.stop(true)))

test('a network member sends a message: 201, the peer sees it in the thread and the inbox, both sockets get dm', async () => {
  const t = await setup()
  const a = await t.user({ skrName: 'ana.skr', verified: true })
  const b = await t.user()
  await t.shake(a, b)

  const response = await t.send(a, b, 'gm', 'first')
  expect(response.status).toBe(201)
  const { message } = (await response.json()) as { message: DmMessage }
  expect(message).toEqual({
    id: expect.any(Number),
    from: a.address,
    text: 'gm',
    at: '2026-12-10T10:00:00.000Z',
    clientId: 'first',
  })
  expect(await t.history(b, a)).toEqual({ peer: a.actor, messages: [message], nextBefore: null, peerReadUpTo: 0 })
  expect(await t.history(a, b)).toEqual({ peer: b.actor, messages: [message], nextBefore: null, peerReadUpTo: 0 })
  expect(await t.inbox(b)).toEqual([{ peer: a.actor, last: message, unread: 1, peerReadUpTo: 0 }])
  expect(await t.inbox(a)).toEqual([{ peer: b.actor, last: message, unread: 0, peerReadUpTo: 0 }])
  expect(t.sent).toHaveLength(2)
  expect(t.dms(b)).toEqual([{ t: 'dm', peer: a.address, message }])
  expect(t.dms(a)).toEqual([{ t: 'dm', peer: b.address, message }])
  expect(t.timers).toEqual([])
})

test('a network member with no messages yet gets an empty thread, and the inbox leaves out people with no thread', async () => {
  const t = await setup()
  const [a, b] = [await t.user(), await t.user()]
  await t.shake(b, a)
  expect(await t.history(a, b)).toEqual({ peer: b.actor, messages: [], nextBefore: null, peerReadUpTo: 0 })
  expect(await t.inbox(a)).toEqual([])
})

test('the text is trimmed at the ends, keeps tabs, new lines, joined emoji and accents, and may have maxChars code points', async () => {
  const t = await setup()
  const [a, b] = [await t.user(), await t.user()]
  await t.shake(a, b)
  expect((await t.sendOk(a, b, '  hi\n\tthere \n')).text).toBe('hi\n\tthere')
  for (const text of [
    'a\r\nb',
    'cafe\u0301',
    '\u{1F469}\u200d\u{1F4BB}',
    `a${'\u0301'.repeat(10)}`,
    '\u05e9\u05dc\u05d5\u05dd \u200f!',
  ])
    expect((await t.sendOk(a, b, text)).text).toBe(text)
  const longest = '\u{1F600}'.repeat(DM_LIMITS.maxChars)
  expect((await t.sendOk(a, b, longest)).text).toBe(longest)
})

test('a bad body answers 400 bad_request and stores nothing', async () => {
  const t = await setup()
  const [a, b] = [await t.user(), await t.user()]
  await t.shake(a, b)
  const bodies = [
    { text: '   \n ', clientId: 'x' },
    { text: 'a'.repeat(DM_LIMITS.maxChars + 1), clientId: 'x' },
    { text: '\u{1F600}'.repeat(DM_LIMITS.maxChars + 1), clientId: 'x' },
    { text: 'a\u0000b', clientId: 'x' },
    { text: 'a\u001bb', clientId: 'x' },
    { text: 'a\u007fb', clientId: 'x' },
    { text: 'a\u0085b', clientId: 'x' },
    { text: '\u200b', clientId: 'x' },
    { text: '\u2800\u3164 \u2060', clientId: 'x' },
    { text: '\u202epay this', clientId: 'x' },
    { text: 'see \u2066addr\u2069', clientId: 'x' },
    { text: `a${'\u0301'.repeat(11)}`, clientId: 'x' },
    '{"text":"hi\\ud800there","clientId":"x"}',
    '{"text":"end\\udc00","clientId":"x"}',
    { text: 5, clientId: 'x' },
    { text: 'hi' },
    { text: 'hi', clientId: '' },
    { text: 'hi', clientId: 'a'.repeat(DM_LIMITS.maxClientIdLength + 1) },
    { text: 'hi', clientId: 'has space' },
    { text: 'hi', clientId: 7 },
    'not json',
  ]
  for (const body of bodies) {
    const response = await t.call('POST', `/dm/${b.address}`, a.token, body)
    expect({ body, status: response.status, error: ((await response.json()) as { error: string }).error }).toEqual({
      body,
      status: 400,
      error: 'bad_request',
    })
  }
  expect(await t.count('dm_messages')).toBe(0)
  expect(await t.count('dm_threads')).toBe(0)
  expect(t.sent).toEqual([])
})

test('a person outside the network gets 403 not_in_network on send, history and read; a pending handshake is not enough', async () => {
  const t = await setup()
  const [a, b] = [await t.user(), await t.user()]
  await t.shake(a, b, 'pending')
  for (const response of [
    await t.send(a, b, 'hi'),
    await t.call('GET', `/dm/${b.address}`, a.token),
    await t.read(a, b, 1),
  ]) {
    expect(response.status).toBe(403)
    expect(((await response.json()) as { error: string }).error).toBe('not_in_network')
  }
  expect(await t.count('dm_messages')).toBe(0)
})

test('an unknown address, the own address and a block in either direction give the same 404 not_found', async () => {
  const t = await setup()
  const [a, b, c] = [await t.user(), await t.user(), await t.user()]
  await t.shake(a, b)
  await t.shake(a, c)
  await t.block(c, a)
  const unknown = { ...b, address: getAddressDecoder().decode(new Uint8Array(32).fill(7)) }
  for (const peer of [unknown, a, c]) {
    for (const response of [
      await t.send(a, peer, 'hi'),
      await t.call('GET', `/dm/${peer.address}`, a.token),
      await t.read(a, peer, 1),
    ]) {
      expect(response.status).toBe(404)
      expect(((await response.json()) as { error: string }).error).toBe('not_found')
    }
  }
  expect(await t.count('dm_messages')).toBe(0)
})

test('a block after a talk hides the thread from both inboxes and stops both sides', async () => {
  const t = await setup()
  const [a, b, c] = [await t.user(), await t.user(), await t.user()]
  await t.shake(a, b)
  await t.shake(a, c)
  const toB = await t.sendOk(a, b, 'hi b')
  const toC = await t.sendOk(a, c, 'hi c')
  await t.block(a, b)
  expect(await t.inbox(a)).toEqual([{ peer: c.actor, last: toC, unread: 0, peerReadUpTo: 0 }])
  expect(await t.inbox(b)).toEqual([])
  expect((await t.send(b, a, 'still there?')).status).toBe(404)
  expect((await t.send(a, b, 'bye')).status).toBe(404)
  expect((await t.read(b, a, toB.id)).status).toBe(404)
  expect(t.reads(a)).toEqual([])
  await t.deps.db`delete from blocks`
  expect((await t.history(a, b)).peerReadUpTo).toBe(0)
})

test('a retry with the same clientId gives 200 with the stored message and sends nothing; the key is per sender', async () => {
  const t = await setup()
  const [a, b] = [await t.user(), await t.user()]
  await t.shake(a, b)
  const first = await t.send(a, b, 'hi', 'k1')
  const { message } = (await first.json()) as { message: DmMessage }
  t.state.clock += 5_000
  const again = await t.send(a, b, ' hi ', 'k1')
  expect(again.status).toBe(200)
  expect(await again.json()).toEqual({ message })
  expect(t.dms(b)).toHaveLength(1)
  const reused = await t.send(a, b, 'hi, edited', 'k1')
  expect(reused.status).toBe(400)
  expect(((await reused.json()) as { error: string }).error).toBe('bad_request')
  expect(await t.count('dm_messages')).toBe(1)
  const fromB = await t.send(b, a, 'yo', 'k1')
  expect(fromB.status).toBe(201)
  expect(await t.count('dm_messages')).toBe(2)
})

test('history pages run newest first, DM_LIMITS.page per page, and a bad before gives 400', async () => {
  const t = await setup()
  const [a, b] = [await t.user(), await t.user()]
  await t.shake(a, b)
  const all: DmMessage[] = []
  for (let i = 0; i < DM_LIMITS.page + 5; i++) {
    t.state.clock += 7_000 // under the flood limit
    all.push(await t.sendOk(i % 2 ? b : a, i % 2 ? a : b, `m${i}`))
  }
  const newest = all.toReversed()

  const first = await t.history(a, b)
  expect(first.messages).toEqual(newest.slice(0, DM_LIMITS.page))
  expect(first.nextBefore).toBe(newest[DM_LIMITS.page - 1]!.id)
  const second = await t.history(a, b, first.nextBefore!)
  expect(second).toEqual({ peer: b.actor, messages: newest.slice(DM_LIMITS.page), nextBefore: null, peerReadUpTo: 0 })

  for (let i = all.length; i < DM_LIMITS.page * 2; i++) {
    t.state.clock += 7_000
    all.push(await t.sendOk(a, b, `m${i}`))
  }
  const full = await t.history(a, b, (await t.history(a, b)).nextBefore!)
  expect(full.messages).toHaveLength(DM_LIMITS.page)
  expect(full.nextBefore).toBeNull()

  expect((await t.history(a, b, '9'.repeat(30))).messages).toEqual(all.toReversed().slice(0, DM_LIMITS.page))
  for (const before of ['abc', '-1', '1.5', '']) {
    const response = await t.call('GET', `/dm/${b.address}?before=${before}`, a.token)
    expect({ before, status: response.status }).toEqual({ before, status: 400 })
  }
})

test('the read mark moves up to upTo, never down, never past the newest message; each move up tells the peer once', async () => {
  const t = await setup()
  const [a, b, c] = [await t.user(), await t.user(), await t.user()]
  await t.shake(a, b)
  await t.shake(b, c)
  const m1 = await t.sendOk(a, b, 'one')
  const m2 = await t.sendOk(a, b, 'two')
  const unread = async () => (await t.inbox(b))[0]!.unread
  const seen = (upTo: number) => ({ t: 'dm_read' as const, peer: b.address, upTo })

  expect((await t.read(b, a, m1.id)).status).toBe(204)
  expect(await unread()).toBe(1)
  expect(t.reads(a)).toEqual([seen(m1.id)])
  expect((await t.history(a, b)).peerReadUpTo).toBe(m1.id)
  expect((await t.inbox(a))[0]!.peerReadUpTo).toBe(m1.id)
  expect((await t.read(b, a, m1.id)).status).toBe(204)
  expect((await t.read(b, a, 0)).status).toBe(204)
  expect(await unread()).toBe(1)
  expect(t.reads(a)).toEqual([seen(m1.id)])
  expect((await t.read(b, a, Number.MAX_SAFE_INTEGER)).status).toBe(204)
  expect(await unread()).toBe(0)
  expect(t.reads(a)).toEqual([seen(m1.id), seen(m2.id)])
  expect((await t.history(b, a)).peerReadUpTo).toBe(0)
  const three = await t.sendOk(a, b, 'three')
  expect(await unread()).toBe(1)
  const reply = await t.sendOk(b, a, 'my own reply')
  expect(await unread()).toBe(1)
  expect((await t.inbox(a))[0]!.unread).toBe(1)
  expect((await t.read(a, b, reply.id)).status).toBe(204)
  expect((await t.inbox(a))[0]!.unread).toBe(0)
  expect(await unread()).toBe(1)
  expect(t.reads(b)).toEqual([{ t: 'dm_read', peer: a.address, upTo: reply.id }])
  expect((await t.read(b, a, Number.MAX_SAFE_INTEGER)).status).toBe(204)
  expect((await t.read(b, a, Number.MAX_SAFE_INTEGER)).status).toBe(204)
  expect(t.reads(a)).toEqual([seen(m1.id), seen(m2.id), seen(three.id)])
  expect((await t.history(a, b)).peerReadUpTo).toBe(three.id)

  expect((await t.read(b, c, 5)).status).toBe(204)
  expect(t.reads(c)).toEqual([])
  for (const upTo of ['5', -1, 1.5, null]) expect((await t.read(b, a, upTo)).status).toBe(400)
})

test('the inbox lists threads by newest message first', async () => {
  const t = await setup()
  const [a, b, c] = [await t.user(), await t.user(), await t.user()]
  await t.shake(a, b)
  await t.shake(c, a)
  await t.sendOk(a, b, 'to b')
  const fromC = await t.sendOk(c, a, 'from c')
  expect((await t.inbox(a)).map((thread) => thread.peer.address)).toEqual([c.address, b.address])
  const toB = await t.sendOk(b, a, 'back')
  expect(await t.inbox(a)).toEqual([
    { peer: b.actor, last: toB, unread: 1, peerReadUpTo: 0 },
    { peer: c.actor, last: fromC, unread: 1, peerReadUpTo: 0 },
  ])
})

test('deleting an account deletes its threads and messages on both sides', async () => {
  const t = await setup()
  const [a, b, c] = [await t.user(), await t.user(), await t.user()]
  await t.shake(a, b)
  await t.shake(b, c)
  await t.sendOk(a, b, 'hi')
  await t.sendOk(b, a, 'hey')
  const kept = await t.sendOk(b, c, 'stays')
  expect((await t.call('DELETE', '/me', a.token)).status).toBe(204)
  expect(await t.inbox(b)).toEqual([{ peer: c.actor, last: kept, unread: 0, peerReadUpTo: 0 }])
  expect(await t.count('dm_threads')).toBe(1)
  expect(await t.count('dm_messages')).toBe(1)
})

test('an account deleted while a send or a read body arrives gets 401 and nothing changes', async () => {
  const t = await setup()
  const [a, b] = [await t.user(), await t.user()]
  await t.shake(a, b)
  const send = t.held('POST', `/dm/${b.address}`, { text: 'late', clientId: 'x' }, a.token)
  const read = t.held('PUT', `/dm/${b.address}/read`, { upTo: 1 }, a.token)
  expect((await t.call('DELETE', '/me', a.token)).status).toBe(204)
  send.release()
  read.release()
  for (const response of [await send.response, await read.response]) {
    expect(response.status).toBe(401)
    expect(((await response.json()) as { error: string }).error).toBe('unauthorized')
  }
  expect(await t.count('dm_messages')).toBe(0)
  expect(t.dms(b)).toEqual([])
})

test('who can message is the network: the same people as GET /me/network, whatever the handshake rows say', async () => {
  const t = await setup()
  const me = await t.user()
  const [met, pending, blockedMe, iBlocked, noRoom, gone] = [
    await t.user(),
    await t.user(),
    await t.user(),
    await t.user(),
    await t.user(),
    await t.user(),
  ]
  await t.shake(me, met)
  await t.shake(me, pending, 'pending')
  await t.shake(blockedMe, me)
  await t.block(blockedMe, me)
  await t.shake(me, iBlocked)
  await t.block(me, iBlocked)
  await t.shake(me, noRoom, 'complete', 'no-such-room')
  await t.shake(me, gone)
  await t.deps.db`update handshakes set profile_b = null where profile_b = ${gone.id}`
  const network = ((await (await t.call('GET', '/me/network', me.token)).json()) as NetworkResponse).people.map(
    (person) => person.address,
  )
  for (const other of [met, pending, blockedMe, iBlocked, noRoom, gone]) {
    const status = (await t.call('GET', `/dm/${other.address}`, me.token)).status
    expect({ who: other.id, inNetwork: network.includes(other.address), ok: status === 200 }).toEqual({
      who: other.id,
      inNetwork: status === 200,
      ok: status === 200,
    })
  }
  expect(network).toEqual([met.address])
})

test('the inbox shows at most DM_LIMITS.maxThreads threads, and a blocked thread takes no place', async () => {
  const t = await setup()
  const me = await t.user()
  const people: User[] = []
  for (let i = 0; i < DM_LIMITS.maxThreads + 2; i++) people.push(await t.user())
  for (const person of people) {
    await t.shake(person, me)
    await t.sendOk(person, me, 'hi')
  }
  await t.block(me, people.at(-1)!)
  const threads = await t.inbox(me)
  expect(threads).toHaveLength(DM_LIMITS.maxThreads)
  expect(threads.map((thread) => thread.peer.address)).toEqual(
    people
      .slice(1, -1)
      .toReversed()
      .map((person) => person.address),
  )
})

test('message IDs are never used again, also after an account delete frees the newest ones', async () => {
  const t = await setup()
  const [a, b, c, d] = [await t.user(), await t.user(), await t.user(), await t.user()]
  await t.shake(a, b)
  await t.shake(c, d)
  await t.sendOk(a, b, 'one')
  const top = await t.sendOk(a, b, 'two')
  expect((await t.call('DELETE', '/me', a.token)).status).toBe(204)
  expect((await t.sendOk(c, d, 'three')).id).toBeGreaterThan(top.id)
})

test('a socket whose session ended gets no dm and is closed with sessionExpired', async () => {
  const t = await setup()
  const [a, b] = [await t.user(), await t.user()]
  await t.shake(a, b)
  const host = t.serve()
  const ws = new WebSocket(`ws://${host}/ws?token=${b.token}`)
  const frames: string[] = []
  ws.onmessage = (event) => frames.push(String(event.data))
  const closed = new Promise<number>((resolve) => (ws.onclose = (event) => resolve(event.code)))
  await new Promise((resolve) => (ws.onopen = resolve))
  await Bun.sleep(50)
  const before = frames.length
  t.state.clock += 24 * 3_600_000 + 1
  const fresh = { ...a, token: await createSession(t.deps.db, a.id, t.state.clock) }
  await t.sendOk(fresh, b, 'secret')
  expect(await closed).toBe(WS_CLOSE.sessionExpired)
  expect(frames.slice(before).some((frame) => frame.includes('secret'))).toBe(false)
})

test('a demo person answers each new message once, about 2 s later, only while the demo crew is on', async () => {
  const t = await setup({ demoCrew: true })
  const a = await t.user()
  const kai = await t.user({ skrName: 'kai.demo', demo: true })
  await t.shake(a, kai)
  const mine = await t.sendOk(a, kai, 'hi kai')
  expect((await t.send(a, kai, 'hi kai', mine.clientId)).status).toBe(200)
  expect(t.timers.map(({ ms }) => ms)).toEqual([2_000])

  t.state.clock += 2_000
  await t.timers.shift()!.run()
  const { messages } = await t.history(a, kai)
  expect(messages).toHaveLength(2)
  const reply = messages[0]!
  await t.sendOk(a, kai, 'and again')
  await t.timers.shift()!.run()
  const after = (await t.history(a, kai)).messages
  expect(after).toHaveLength(4)
  expect(after[0]!.from).toBe(kai.address)
  expect(after[0]!.text).not.toBe(reply.text)
  expect(reply).toMatchObject({ from: kai.address, at: '2026-12-10T10:00:02.000Z', clientId: 'demo-1' })
  expect(after[0]!.clientId).toBe('demo-2')
  expect(reply.text.length).toBeGreaterThan(0)
  expect(t.dms(a)).toContainEqual({ t: 'dm', peer: kai.address, message: reply })
  expect(t.pushes.filter(({ to }) => to === a.id)).toEqual([
    { to: a.id, from: { address: kai.address, skrName: 'kai.demo' } },
    { to: a.id, from: { address: kai.address, skrName: 'kai.demo' } },
  ])
  expect((await t.inbox(a))[0]).toEqual({ peer: kai.actor, last: after[0], unread: 2, peerReadUpTo: after[1]!.id })
  expect(t.reads(a)).toEqual([
    { t: 'dm_read', peer: kai.address, upTo: mine.id },
    { t: 'dm_read', peer: kai.address, upTo: after[1]!.id },
  ])

  const off = await setup()
  const [x, mira] = [await off.user(), await off.user({ demo: true })]
  await off.shake(x, mira)
  await off.sendOk(x, mira, 'hello')
  expect(off.timers).toEqual([])
})

test('a demo answer is dropped when the sender blocked the demo person or deleted the account before it runs', async () => {
  const t = await setup({ demoCrew: true })
  const [a, b] = [await t.user(), await t.user()]
  const [kai, mira] = [await t.user({ demo: true }), await t.user({ demo: true })]
  await t.shake(a, kai)
  await t.shake(b, mira)
  await t.sendOk(a, kai, 'hi')
  await t.sendOk(b, mira, 'hi')
  await t.block(a, kai)
  expect((await t.call('DELETE', '/me', b.token)).status).toBe(204)
  const before = t.sent.length
  for (const { run } of t.timers.splice(0)) await run()
  expect(t.sent.length).toBe(before)
  expect(await t.count('dm_messages')).toBe(1)
})

test('a block or a peer delete that commits while a send waits for the write lock stops the message', async () => {
  const t = await setup()
  const [a, b, c] = [await t.user(), await t.user(), await t.user()]
  await t.shake(a, b)
  await t.shake(a, c)
  const change = t.hold(async (tx) => {
    await tx`insert into blocks (blocker_profile_id, blocked_address, created_at) values (${b.id}, ${a.address}, 'now')`
    await tx`delete from profiles where id = ${c.id}`
  })
  const sends = [t.send(a, b, 'hi b'), t.send(a, c, 'hi c')]
  await Bun.sleep(100)
  change.release()
  await change.done
  for (const response of await Promise.all(sends)) {
    expect(response.status).toBe(404)
    expect(((await response.json()) as { error: string }).error).toBe('not_found')
  }
  expect(await t.count('dm_messages')).toBe(0)
  expect(t.sent).toEqual([])
})

test('sends with one clientId at the same time store one message and answer each with it, never a 500', async () => {
  const t = await setup()
  const [a, b] = [await t.user(), await t.user()]
  await t.shake(a, b)
  await t.sendOk(b, a, 'the thread exists')
  const responses = await Promise.all(Array.from({ length: 4 }, () => t.send(a, b, 'hi', 'same')))
  expect(responses.map((response) => response.status).toSorted()).toEqual([200, 200, 200, 201])
  const bodies = await Promise.all(responses.map((response) => response.json()))
  for (const body of bodies) expect(body).toEqual(bodies[0])
  expect(await t.count('dm_messages')).toBe(2)
  expect(await t.count('dm_threads')).toBe(1)
  expect(t.dms(b)).toHaveLength(2)
})

test('profile IDs whose code-unit order differs from a natural locale order make one thread that works both ways', async () => {
  const t = await setup()
  const upper = await t.user({ id: 'B-upper' })
  const lower = await t.user({ id: 'a-lower' })
  await t.shake(lower, upper)
  const one = await t.sendOk(upper, lower, 'one')
  const two = await t.sendOk(lower, upper, 'two')
  expect((await t.history(upper, lower)).messages).toEqual([two, one])
  expect((await t.read(lower, upper, one.id)).status).toBe(204)
  expect(await t.inbox(lower)).toEqual([{ peer: upper.actor, last: two, unread: 0, peerReadUpTo: 0 }])
  expect(await t.inbox(upper)).toEqual([{ peer: lower.actor, last: two, unread: 1, peerReadUpTo: one.id }])
  expect([...(await t.deps.db`select profile_low, profile_high from dm_threads`)]).toEqual([
    { profile_low: 'B-upper', profile_high: 'a-lower' },
  ])
})

test('a flood gets 429 rate_limited: 10 a minute to one person, 30 a minute in all; a minute later it sends again', async () => {
  const t = await setup()
  const a = await t.user()
  const peers = await Promise.all(Array.from({ length: 4 }, () => t.user()))
  for (const p of peers) await t.shake(a, p)

  for (let i = 0; i < 10; i++) expect((await t.send(a, peers[0]!, `m${i}`, `p0-${i}`)).status).toBe(201)
  const flood = await t.send(a, peers[0]!, 'one more', 'p0-x')
  expect(flood.status).toBe(429)
  expect(((await flood.json()) as { error: string }).error).toBe('rate_limited')

  for (let i = 0; i < 10; i++) expect((await t.send(a, peers[1]!, `m${i}`, `p1-${i}`)).status).toBe(201)
  for (let i = 0; i < 10; i++) expect((await t.send(a, peers[2]!, `m${i}`, `p2-${i}`)).status).toBe(201)
  expect((await t.send(a, peers[3]!, 'over 30', 'p3-0')).status).toBe(429)

  t.state.clock += 60_001
  expect((await t.send(a, peers[0]!, 'later', 'p0-later')).status).toBe(201)
})

test('a new message pushes once to the peer with the sender; a retry and a refused send push nothing', async () => {
  const t = await setup()
  const [a, b, stranger] = [await t.user({ skrName: 'ana.skr' }), await t.user(), await t.user()]
  await t.shake(a, b)
  const first = await t.sendOk(a, b, 'hi')
  expect(t.pushes).toEqual([{ to: b.id, from: { address: a.address, skrName: 'ana.skr' } }])
  expect((await t.send(a, b, 'hi', first.clientId)).status).toBe(200)
  expect((await t.send(a, stranger, 'hi')).status).toBe(403)
  await t.block(b, a)
  expect((await t.send(a, b, 'still there?')).status).toBe(404)
  expect(t.pushes).toHaveLength(1)
})
