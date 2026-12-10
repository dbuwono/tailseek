import { getAddressDecoder } from '@solana/kit'
import {
  DM_LIMITS,
  type DmHistoryResponse,
  type DmInboxResponse,
  type DmMessage,
  type FeedActor,
  type WsServerMessage,
} from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { loadEnv } from '../env'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-10T10:00:00Z')

type User = { id: string; address: string; token: string; actor: FeedActor }

/**
 * A fresh app. `user` inserts a profile, `shake` a handshake row between two users, `block` a block. The hub records
 * every message it sends, and `later` keeps its runs in `timers` until the test runs them.
 */
function setup({ demoCrew = false } = {}) {
  const state = { clock: START }
  const timers: { run: () => void; ms: number }[] = []
  const deps = makeDeps({
    now: () => state.clock,
    later: (run, ms) => void timers.push({ run, ms }),
    env: loadEnv({
      COINGECKO_API_KEY: 'test-key',
      PUBLIC_BASE_URL: 'https://api.tailseek.test',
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
  const user = (patch: { skrName?: string; verified?: boolean; demo?: boolean } = {}): User => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    deps.db.run('insert into profiles (id, address, sgt_mint, skr_name, demo, created_at) values (?, ?, ?, ?, ?, ?)', [
      id,
      address,
      patch.verified ? `mint-${id}` : null,
      patch.skrName ?? null,
      patch.demo ? 1 : 0,
      'now',
    ])
    const actor = { address, skrName: patch.skrName ?? null, verified: !!patch.verified, demo: !!patch.demo }
    return { id, address, token: createSession(deps.db, id, START), actor }
  }
  const shake = (a: User, b: User, status = 'complete') => {
    const id = crypto.randomUUID()
    deps.db.run(
      `insert into handshakes (id, wave_id, room_id, profile_a, profile_b, salt, memo, signature_a, signature_b, status, created_at)
       values (?, ?, 'room', ?, ?, 's', 'm', ?, ?, ?, 'now')`,
      [id, id, a.id, b.id, `sig-a-${id}`, `sig-b-${id}`, status],
    )
  }
  const block = (blocker: User, target: User) =>
    deps.db.run("insert into blocks (blocker_profile_id, blocked_address, created_at) values (?, ?, 'now')", [
      blocker.id,
      target.address,
    ])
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
  const count = (table: string) => (deps.db.query(`select count(*) as n from ${table}`).get() as { n: number }).n
  const dms = (who: User) =>
    sent.filter(({ profileId, message }) => profileId === who.id && message.t === 'dm').map(({ message }) => message)
  /** A request with a content-length whose body arrives only after `release()`, as from a slow phone. */
  const held = (path: string, body: unknown, token: string) => {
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
      method: 'POST',
      headers: { ...headers(token), 'content-length': String(bytes.length) },
      body: stream,
      duplex: 'half',
    } as RequestInit)
    return { response, release }
  }
  return { state, deps, timers, sent, call, user, shake, block, send, sendOk, history, inbox, read, count, dms, held }
}

test('a network member sends a message: 201, the peer sees it in the thread and the inbox, both sockets get dm', async () => {
  const t = setup()
  const a = t.user({ skrName: 'ana.skr', verified: true })
  const b = t.user()
  t.shake(a, b)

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
  expect(await t.history(b, a)).toEqual({ peer: a.actor, messages: [message], nextBefore: null })
  expect(await t.history(a, b)).toEqual({ peer: b.actor, messages: [message], nextBefore: null })
  expect(await t.inbox(b)).toEqual([{ peer: a.actor, last: message, unread: 1 }])
  expect(await t.inbox(a)).toEqual([{ peer: b.actor, last: message, unread: 0 }])
  expect(t.sent).toEqual([
    { profileId: b.id, message: { t: 'dm', peer: a.address, message } },
    { profileId: a.id, message: { t: 'dm', peer: b.address, message } },
  ])
  expect(t.timers).toEqual([])
})

test('a network member with no messages yet gets an empty thread, and the inbox leaves out people with no thread', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  t.shake(b, a)
  expect(await t.history(a, b)).toEqual({ peer: b.actor, messages: [], nextBefore: null })
  expect(await t.inbox(a)).toEqual([])
})

test('the text is trimmed at the ends, keeps tabs and new lines, and may have exactly maxChars code points', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  t.shake(a, b)
  expect((await t.sendOk(a, b, '  hi\n\tthere \n')).text).toBe('hi\n\tthere')
  const longest = '\u{1F600}'.repeat(DM_LIMITS.maxChars)
  expect((await t.sendOk(a, b, longest)).text).toBe(longest)
})

test('a bad body answers 400 bad_request and stores nothing', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  t.shake(a, b)
  const bodies = [
    { text: '   \n ', clientId: 'x' },
    { text: 'a'.repeat(DM_LIMITS.maxChars + 1), clientId: 'x' },
    { text: '\u{1F600}'.repeat(DM_LIMITS.maxChars + 1), clientId: 'x' },
    { text: 'a\u0000b', clientId: 'x' },
    { text: 'a\u001bb', clientId: 'x' },
    { text: 'a\u007fb', clientId: 'x' },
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
  expect(t.count('dm_messages')).toBe(0)
  expect(t.count('dm_threads')).toBe(0)
  expect(t.sent).toEqual([])
})

test('a person outside the network gets 403 not_in_network on send, history and read; a pending handshake is not enough', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  t.shake(a, b, 'pending')
  for (const response of [
    await t.send(a, b, 'hi'),
    await t.call('GET', `/dm/${b.address}`, a.token),
    await t.read(a, b, 1),
  ]) {
    expect(response.status).toBe(403)
    expect(((await response.json()) as { error: string }).error).toBe('not_in_network')
  }
  expect(t.count('dm_messages')).toBe(0)
})

test('an unknown address, the own address and a block in either direction give the same 404 not_found', async () => {
  const t = setup()
  const [a, b, c] = [t.user(), t.user(), t.user()]
  t.shake(a, b)
  t.shake(a, c)
  t.block(c, a)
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
  expect(t.count('dm_messages')).toBe(0)
})

test('a block after a talk hides the thread from both inboxes and stops both sides', async () => {
  const t = setup()
  const [a, b, c] = [t.user(), t.user(), t.user()]
  t.shake(a, b)
  t.shake(a, c)
  await t.sendOk(a, b, 'hi b')
  const toC = await t.sendOk(a, c, 'hi c')
  t.block(a, b)
  expect(await t.inbox(a)).toEqual([{ peer: c.actor, last: toC, unread: 0 }])
  expect(await t.inbox(b)).toEqual([])
  expect((await t.send(b, a, 'still there?')).status).toBe(404)
  expect((await t.send(a, b, 'bye')).status).toBe(404)
})

test('a retry with the same clientId gives 200 with the stored message and sends nothing; the key is per sender', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  t.shake(a, b)
  const first = await t.send(a, b, 'hi', 'k1')
  const { message } = (await first.json()) as { message: DmMessage }
  t.state.clock += 5_000
  const again = await t.send(a, b, 'hi, edited', 'k1')
  expect(again.status).toBe(200)
  expect(await again.json()).toEqual({ message })
  expect(t.dms(b)).toHaveLength(1)
  const fromB = await t.send(b, a, 'yo', 'k1')
  expect(fromB.status).toBe(201)
  expect(t.count('dm_messages')).toBe(2)
})

test('history pages run newest first, DM_LIMITS.page per page, and a bad before gives 400', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  t.shake(a, b)
  const all: DmMessage[] = []
  for (let i = 0; i < DM_LIMITS.page + 5; i++) all.push(await t.sendOk(i % 2 ? b : a, i % 2 ? a : b, `m${i}`))
  const newest = all.toReversed()

  const first = await t.history(a, b)
  expect(first.messages).toEqual(newest.slice(0, DM_LIMITS.page))
  expect(first.nextBefore).toBe(newest[DM_LIMITS.page - 1]!.id)
  const second = await t.history(a, b, first.nextBefore!)
  expect(second).toEqual({ peer: b.actor, messages: newest.slice(DM_LIMITS.page), nextBefore: null })

  for (const before of ['abc', '-1', '1.5', '']) {
    const response = await t.call('GET', `/dm/${b.address}?before=${before}`, a.token)
    expect({ before, status: response.status }).toEqual({ before, status: 400 })
  }
})

test('the read mark moves up to upTo, never down, never past the newest message, so a later message is unread', async () => {
  const t = setup()
  const [a, b, c] = [t.user(), t.user(), t.user()]
  t.shake(a, b)
  t.shake(b, c)
  const m1 = await t.sendOk(a, b, 'one')
  await t.sendOk(a, b, 'two')
  const unread = async () => (await t.inbox(b))[0]!.unread

  expect((await t.read(b, a, m1.id)).status).toBe(204)
  expect(await unread()).toBe(1)
  expect((await t.read(b, a, 0)).status).toBe(204)
  expect(await unread()).toBe(1)
  expect((await t.read(b, a, Number.MAX_SAFE_INTEGER)).status).toBe(204)
  expect(await unread()).toBe(0)
  await t.sendOk(a, b, 'three')
  expect(await unread()).toBe(1)
  await t.sendOk(b, a, 'my own reply')
  expect(await unread()).toBe(1)

  expect((await t.read(b, c, 5)).status).toBe(204)
  for (const upTo of ['5', -1, 1.5, null]) expect((await t.read(b, a, upTo)).status).toBe(400)
})

test('the inbox lists threads by newest message first', async () => {
  const t = setup()
  const [a, b, c] = [t.user(), t.user(), t.user()]
  t.shake(a, b)
  t.shake(c, a)
  await t.sendOk(a, b, 'to b')
  const fromC = await t.sendOk(c, a, 'from c')
  expect((await t.inbox(a)).map((thread) => thread.peer.address)).toEqual([c.address, b.address])
  const toB = await t.sendOk(b, a, 'back')
  expect(await t.inbox(a)).toEqual([
    { peer: b.actor, last: toB, unread: 1 },
    { peer: c.actor, last: fromC, unread: 1 },
  ])
})

test('deleting an account deletes its threads and messages on both sides', async () => {
  const t = setup()
  const [a, b, c] = [t.user(), t.user(), t.user()]
  t.shake(a, b)
  t.shake(b, c)
  await t.sendOk(a, b, 'hi')
  await t.sendOk(b, a, 'hey')
  const kept = await t.sendOk(b, c, 'stays')
  expect((await t.call('DELETE', '/me', a.token)).status).toBe(204)
  expect(await t.inbox(b)).toEqual([{ peer: c.actor, last: kept, unread: 0 }])
  expect(t.count('dm_threads')).toBe(1)
  expect(t.count('dm_messages')).toBe(1)
})

test('an account deleted while its message body arrives gets 401 and stores nothing', async () => {
  const t = setup()
  const [a, b] = [t.user(), t.user()]
  t.shake(a, b)
  const { response, release } = t.held(`/dm/${b.address}`, { text: 'late', clientId: 'x' }, a.token)
  t.deps.db.run('delete from profiles where id = ?', [a.id])
  release()
  expect((await response).status).toBe(401)
  expect(t.count('dm_messages')).toBe(0)
  expect(t.sent).toEqual([])
})

test('a demo person answers each new message once, about 2 s later, only while the demo crew is on', async () => {
  const t = setup({ demoCrew: true })
  const a = t.user()
  const kai = t.user({ skrName: 'kai.demo', demo: true })
  t.shake(a, kai)
  const mine = await t.sendOk(a, kai, 'hi kai')
  expect((await t.send(a, kai, 'hi kai', mine.clientId)).status).toBe(200)
  expect(t.timers.map(({ ms }) => ms)).toEqual([2_000])

  t.state.clock += 2_000
  t.timers.shift()!.run()
  const { messages } = await t.history(a, kai)
  expect(messages).toHaveLength(2)
  const reply = messages[0]!
  expect(reply).toMatchObject({ from: kai.address, at: '2026-12-10T10:00:02.000Z' })
  expect(reply.text.length).toBeGreaterThan(0)
  expect(t.dms(a).at(-1)).toEqual({ t: 'dm', peer: kai.address, message: reply })
  expect((await t.inbox(a))[0]).toEqual({ peer: kai.actor, last: reply, unread: 1 })

  const off = setup()
  const [x, mira] = [off.user(), off.user({ demo: true })]
  off.shake(x, mira)
  await off.sendOk(x, mira, 'hello')
  expect(off.timers).toEqual([])
})

test('a demo answer is dropped when the sender blocked the demo person or deleted the account before it runs', async () => {
  const t = setup({ demoCrew: true })
  const [a, b] = [t.user(), t.user()]
  const [kai, mira] = [t.user({ demo: true }), t.user({ demo: true })]
  t.shake(a, kai)
  t.shake(b, mira)
  await t.sendOk(a, kai, 'hi')
  await t.sendOk(b, mira, 'hi')
  t.block(a, kai)
  expect((await t.call('DELETE', '/me', b.token)).status).toBe(204)
  const before = t.sent.length
  for (const { run } of t.timers.splice(0)) run()
  expect(t.sent.length).toBe(before)
  expect(t.count('dm_messages')).toBe(1)
})
