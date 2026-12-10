import { getAddressDecoder, getBase58Decoder } from '@solana/kit'
import type { Tier, WsServerMessage } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import type { WalletMetrics } from '../metrics/engine'
import { holding } from '../rooms/test-members'
import { makeDeps } from '../test-deps'
import { createQuests } from './quests'

const START = Date.parse('2026-12-09T10:00:00Z')
const CENTER = { lat: -6.2, lng: 106.8166 }
const GOOD_FIX = { lat: -6.19991, lng: 106.8166, accuracyM: 10, mocked: false }

type User = { id: string; address: string; token: string }

/** A fresh app whose memo check passes every transaction. `sent` keeps every socket message by profile. */
function setup() {
  const state = { clock: START }
  const deps = makeDeps({ now: () => state.clock, memos: async () => 'ok' })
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
  const json = async (method: string, path: string, body?: unknown, token?: string) =>
    (await send(method, path, body, token)).json()
  const user = async ({ verified = false } = {}): Promise<User> => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    await deps.db`insert into profiles (id, address, sgt_mint, created_at)
                  values (${id}, ${address}, ${verified ? `mint-${id}` : null}, 'now')`
    return { id, address, token: await createSession(deps.db, id, state.clock) }
  }
  /** A room with the users in it; then each user gets its metrics, after the background scans of the join ended. */
  const room = async (people: [User, WalletMetrics, string?][]) => {
    const body = { name: 'Solana meetup', ...CENTER, radiusM: 50, isPublic: false }
    const roomId = (await json('POST', '/rooms', body, people[0]![0].token)).roomId as string
    for (const [who, , preset = 'social'] of people)
      await send('POST', `/rooms/${roomId}/join`, { ...GOOD_FIX, preset }, who.token)
    await flush()
    for (const [who, metrics] of people) deps.live.setMetrics(who.id, structuredClone(metrics))
    await flush()
    await deps.live.sweep(deps.write)
    return roomId
  }
  /** The two steps up to the memo: a wave, its accept and the handshake. Returns the handshake ID. */
  const start = async (roomId: string, a: User, b: User) => {
    const { waveId } = await json('POST', `/rooms/${roomId}/waves`, { to: b.address }, a.token)
    await send('POST', `/waves/${waveId}/accept`, undefined, b.token)
    return (await json('POST', '/handshakes', { waveId }, a.token)).handshakeId as string
  }
  const confirm = (handshakeId: string, who: User) =>
    json('POST', `/handshakes/${handshakeId}/confirm`, { txSignature: signature() }, who.token)
  /** A complete handshake between two members of the room. */
  const shake = async (roomId: string, a: User, b: User) => {
    const handshakeId = await start(roomId, a, b)
    await confirm(handshakeId, a)
    expect(await confirm(handshakeId, b)).toEqual({ status: 'complete' })
    return handshakeId
  }
  const quests = async (roomId: string, who: User) =>
    Object.fromEntries(
      (
        (await json('GET', `/rooms/${roomId}/quests`, undefined, who.token)).quests as {
          id: string
          progress: number
        }[]
      ).map((quest) => [quest.id, quest.progress]),
    )
  const badges = async (who: User) =>
    ((await json('GET', '/me/card', undefined, who.token)).badges as { id: string }[]).map((badge) => badge.id).sort()
  const messages = (who: User) =>
    sent.filter(({ profileId, message }) => profileId === who.id && message.t === 'quest').map(({ message }) => message)
  /** Sets the privacy of a user: the preset, the switches that differ from the preset, and the hidden tokens. */
  const privacy = (who: User, preset: string, toggles = {}, hiddenTokens: string[] = []) =>
    send('PUT', '/me/privacy', { preset, toggles, autoApprove: false, hiddenTokens }, who.token)
  return { state, deps, sent, send, json, user, room, start, confirm, shake, quests, badges, messages, privacy }
}

const flush = () => Bun.sleep(150)
const signature = (): string => getBase58Decoder().decode(crypto.getRandomValues(new Uint8Array(64)))
const errorOf = async (response: Response) => [response.status, (await response.json()).error]

/** Wallet metrics with the given holdings (token and tier) and Narrative DNA categories, top first. */
function wallet(holdings: [string, Tier][] = [], categories: string[] = []): WalletMetrics {
  return {
    holdings: holdings.map(([token, tier]) => ({ ...holding(token), tier })),
    dna: categories.map((category, index) => ({ token: `t${index}`, categories: [category], weight: 10 - index })),
    valueUsd: 0,
    unrealizedPnlUsd: 0,
  }
}

test('a new room member has the four quests at 0, and the quest list needs a session and a known room', async () => {
  const t = setup()
  const a = await t.user()
  const roomId = await t.room([[a, wallet()]])

  expect((await t.json('GET', `/rooms/${roomId}/quests`, undefined, a.token)).quests).toEqual([
    {
      id: 'top-token',
      title: "Shake hands with 3 holders of the room's top token",
      progress: 0,
      target: 3,
      badge: 'top-token-trio',
    },
    { id: 'diamond-hand', title: 'Meet a Diamond hand', progress: 0, target: 1, badge: 'met-diamond-hand' },
    { id: 'other-dna', title: 'Meet a different Narrative DNA', progress: 0, target: 1, badge: 'different-dna' },
    { id: 'five-hands', title: 'Shake 5 hands tonight', progress: 0, target: 5, badge: 'five-hands' },
  ])
  expect(await errorOf(await t.send('GET', `/rooms/${'f'.repeat(32)}/quests`, undefined, a.token))).toEqual([
    404,
    'not_found',
  ])
  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/quests`))).toEqual([401, 'unauthorized'])
})

test('a handshake with a member whose card shows a Diamond tier completes "Meet a Diamond hand" and its badge, once', async () => {
  const t = setup()
  const [a, b, c] = await Promise.all([t.user(), t.user(), t.user()])
  const roomId = await t.room([
    [a, wallet([['bonk', 'rock']])],
    [b, wallet([['wif', 'diamond']])],
    [c, wallet([['popcat', 'diamond']])],
  ])

  await t.shake(roomId, a, b)

  expect(await t.quests(roomId, a)).toMatchObject({ 'diamond-hand': 1, 'five-hands': 1 })
  expect(await t.quests(roomId, b)).toMatchObject({ 'diamond-hand': 0, 'five-hands': 1 })
  expect(t.messages(a)).toEqual([
    { t: 'quest', roomId, questId: 'diamond-hand', progress: 1 },
    { t: 'quest', roomId, questId: 'five-hands', progress: 1 },
  ])
  expect(await t.badges(a)).toEqual(['first-handshake', 'met-diamond-hand'])
  expect(await t.badges(b)).toEqual(['first-handshake'])

  await t.shake(roomId, a, c)

  expect(await t.quests(roomId, a)).toMatchObject({ 'diamond-hand': 1, 'five-hands': 2 })
  expect(t.messages(a).filter((message) => message.t === 'quest' && message.questId === 'diamond-hand')).toHaveLength(1)
  const [{ n }] = await t.deps.db`select count(*)::int as n from badges where profile_id = ${a.id}`
  expect(n).toBe(2)
})

test('no quest counts a hidden tier, a member who turned Ghost, or a member who left before the handshake ended', async () => {
  const t = setup()
  const [a, b, c, d] = await Promise.all([t.user(), t.user(), t.user(), t.user()])
  const diamond = wallet([['wif', 'diamond']])
  const roomId = await t.room([
    [a, wallet()],
    [b, diamond],
    [c, diamond],
    [d, diamond],
  ])
  expect((await t.privacy(b, 'social', { tier: false })).status).toBe(200)
  await t.shake(roomId, a, b)
  const ghost = await t.start(roomId, a, c)
  expect((await t.privacy(c, 'ghost')).status).toBe(200)
  await t.confirm(ghost, a)
  expect(await t.confirm(ghost, c)).toEqual({ status: 'complete' })
  const gone = await t.start(roomId, a, d)
  await t.send('POST', `/rooms/${roomId}/leave`, undefined, d.token)
  await t.confirm(gone, a)
  expect(await t.confirm(gone, d)).toEqual({ status: 'complete' })

  expect(await t.quests(roomId, a)).toMatchObject({ 'diamond-hand': 0, 'five-hands': 1 })
  expect(await t.badges(a)).toEqual(['first-handshake'])
})

test('the top-token quest counts 3 different people whose card shows the top token of the Shared Bag', async () => {
  const t = setup()
  const [a, b, c, d, e, f, g] = await Promise.all([
    t.user(),
    t.user(),
    t.user(),
    t.user(),
    t.user(),
    t.user(),
    t.user(),
  ])
  const wif = wallet([['wif', 'rock']])
  const bonk = wallet([['bonk', 'rock']])
  expect((await t.privacy(d, 'social', { token: false })).status).toBe(200)
  const roomId = await t.room([
    [a, wallet([['popcat', 'rock']])],
    [b, wif],
    [c, wif],
    [d, wif],
    [e, bonk],
    [f, wif],
    [g, bonk],
  ])
  expect(t.deps.live.aggregates(roomId).sharedBag[0]).toMatchObject({ token: 'wif', holders: 3 })
  expect((await t.json('GET', `/rooms/${roomId}/leaderboard`, undefined, a.token)).sharedBag[0]).toMatchObject({
    token: 'wif',
    holders: 3,
  })

  for (const who of [e, b, c, d]) await t.shake(roomId, a, who)
  expect(await t.quests(roomId, a)).toMatchObject({ 'top-token': 2, 'five-hands': 4 })
  await t.shake(roomId, a, f)
  await t.shake(roomId, a, g)

  expect(await t.quests(roomId, a)).toMatchObject({ 'top-token': 3, 'five-hands': 5 })
  expect(await t.badges(a)).toEqual(['first-handshake', 'five-hands', 'top-token-trio'])
  const progress = (questId: string) =>
    t.messages(a).flatMap((message) => (message.t === 'quest' && message.questId === questId ? [message.progress] : []))
  expect(progress('top-token')).toEqual([1, 2, 3])
  expect(progress('five-hands')).toEqual([1, 2, 3, 4, 5])
})

test('a token on the hidden list is no holder and no Diamond hand, and a Narrative DNA switch that is off gives no credit', async () => {
  const t = setup()
  const [a, b, c, d, e] = await Promise.all([t.user(), t.user(), t.user(), t.user(), t.user()])
  const mint = getAddressDecoder().decode(new Uint8Array(32).fill(7))
  expect((await t.privacy(b, 'social', {}, [mint])).status).toBe(200)
  expect((await t.privacy(c, 'social', { narrativeDna: false })).status).toBe(200)
  const roomId = await t.room([
    [a, wallet([['popcat', 'rock']], ['meme'])],
    [b, wallet([[mint, 'diamond']], ['meme'])],
    [c, wallet([[mint, 'diamond']], ['defi'])],
    [d, wallet([[mint, 'rock']], ['meme'])],
    [e, wallet([[mint, 'rock']], ['meme'])],
  ])
  expect(t.deps.live.aggregates(roomId).sharedBag[0]).toMatchObject({ token: mint, holders: 3 })

  await t.shake(roomId, a, b)
  expect(await t.quests(roomId, a)).toEqual({ 'top-token': 0, 'diamond-hand': 0, 'other-dna': 0, 'five-hands': 1 })
  await t.shake(roomId, a, c)

  expect(await t.quests(roomId, a)).toEqual({ 'top-token': 1, 'diamond-hand': 1, 'other-dna': 0, 'five-hands': 2 })
})

test('the Narrative DNA quest needs a top category on both cards, and a different one', async () => {
  const t = setup()
  const [a, b, c, d] = await Promise.all([t.user(), t.user(), t.user(), t.user()])
  const roomId = await t.room([
    [a, wallet([], ['meme', 'defi'])],
    [b, wallet([], ['defi'])],
    [c, wallet([], ['meme'])],
    [d, wallet()],
  ])

  await t.shake(roomId, a, c)
  await t.shake(roomId, a, d)
  expect(await t.quests(roomId, a)).toMatchObject({ 'other-dna': 0 })
  await t.shake(roomId, a, b)

  expect(await t.quests(roomId, a)).toMatchObject({ 'other-dna': 1 })
  expect(await t.quests(roomId, b)).toMatchObject({ 'other-dna': 1 })
  expect(await t.quests(roomId, d)).toMatchObject({ 'other-dna': 0 })
  expect(await t.badges(b)).toEqual(['different-dna', 'first-handshake'])
})

test('the 25th completed handshake of a life earns shake-25', async () => {
  const t = setup()
  const a = await t.user()
  const others = await Promise.all(Array.from({ length: 26 }, () => t.user()))
  const roomId = await t.room([[a, wallet()], ...others.map((other): [User, WalletMetrics] => [other, wallet()])])
  const last = await t.start(roomId, others[24]!, a)
  await t.confirm(last, others[24]!)
  await t.confirm(await t.start(roomId, a, others[25]!), a)
  for (const other of others.slice(0, 24)) await t.shake(roomId, a, other)
  expect(await t.badges(a)).toEqual(['first-handshake', 'five-hands'])

  expect(await t.confirm(last, a)).toEqual({ status: 'complete' })

  expect(await t.badges(a)).toEqual(['first-handshake', 'five-hands', 'shake-25'])
  expect(await t.badges(others[24]!)).toEqual(['first-handshake'])
})

test('the leaderboard lists the Social and Open members the caller sees, and the caller, by handshakes in the room', async () => {
  const t = setup()
  const [a, b, c, d, e, outsider] = await Promise.all([
    t.user({ verified: true }),
    t.user(),
    t.user(),
    t.user(),
    t.user(),
    t.user(),
  ])
  await t.deps.db`update profiles set skr_name = 'alice.skr' where id = ${a.id}`
  const roomId = await t.room([
    [a, wallet()],
    [b, wallet(), 'open'],
    [c, wallet(), 'ghost'],
    [d, wallet()],
    [e, wallet()],
  ])
  await t.send('POST', '/blocks', { address: d.address }, a.token)
  await t.shake(roomId, b, a)
  await t.shake(roomId, b, e)
  await t.confirm(await t.start(roomId, e, a), e)
  const board = (who: User) => t.json('GET', `/rooms/${roomId}/leaderboard`, undefined, who.token)
  const [first, second] = [a, e].sort((x, y) => (x.address < y.address ? -1 : 1))
  // Your own row carries your name, which your card need not show to anyone else.
  const row = (who: User) => ({ address: who.address, ...(who === a ? { skrName: 'alice.skr' } : {}) })

  expect(await board(a)).toEqual({
    handshakes: [
      { address: b.address, skrName: null, handshakes: 2, demo: false },
      { ...row(first!), handshakes: 1, demo: false },
      { ...row(second!), handshakes: 1, demo: false },
    ],
    sharedBag: t.deps.live.aggregates(roomId).sharedBag,
  })
  expect((await board(e)).handshakes.find((row: { address: string }) => row.address === b.address)).toEqual({
    address: b.address,
    handshakes: 2,
    demo: false,
  })
  expect((await board(c)).handshakes.map((row: { address: string }) => row.address)).not.toContain(c.address)
  expect((await board(c)).handshakes).toHaveLength(4)
  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/leaderboard`, undefined, outsider.token))).toEqual([
    403,
    'forbidden',
  ])
})

test('My card earns the wallet badges once from a ready read, and keeps them when the metrics change', async () => {
  const t = setup()
  const a = await t.user()
  const store = (metrics: WalletMetrics, status = 'ready') =>
    t.deps.db`
      insert into wallet_metrics_cache (address, status, data, fetched_at)
      values (${a.address}, ${status}, ${metrics}, ${new Date(t.state.clock).toISOString()})
      on conflict (address) do update
        set status = excluded.status, data = excluded.data, fetched_at = excluded.fetched_at`
  const card = async () => (await t.json('GET', '/me/card', undefined, a.token)).badges
  const held = (tier: Tier, dipBuyer: boolean): WalletMetrics => ({
    ...wallet(),
    holdings: [{ ...holding('wif'), tier, dipBuyer }],
  })
  await store(held('diamond', true), 'partial')
  expect(await card()).toEqual([])
  t.state.clock += 16 * 60_000
  expect(await card()).toEqual([])
  t.state.clock -= 16 * 60_000
  await store(held('paper', false))
  expect(await card()).toEqual([])
  await store(held('paper', true))

  expect(await card()).toEqual([{ id: 'dip-buyer', earnedAt: '2026-12-09T10:00:00.000Z' }])
  t.state.clock += 60_000
  await store(held('diamond', false))
  expect(await card()).toEqual([
    { id: 'dip-buyer', earnedAt: '2026-12-09T10:00:00.000Z' },
    { id: 'diamond-hands', earnedAt: '2026-12-09T10:01:00.000Z' },
  ])
  t.state.clock += 60_000
  await store(held('paper', false))

  expect(await card()).toEqual([
    { id: 'dip-buyer', earnedAt: '2026-12-09T10:00:00.000Z' },
    { id: 'diamond-hands', earnedAt: '2026-12-09T10:01:00.000Z' },
  ])
})

test('deleting the account deletes its quest progress and badges', async () => {
  const t = setup()
  const [a, b] = await Promise.all([t.user(), t.user()])
  const roomId = await t.room([
    [a, wallet()],
    [b, wallet()],
  ])
  await t.shake(roomId, a, b)
  const count = async (table: 'quest_credits' | 'badges') =>
    (
      await t.deps.db<{ n: number }[]>`select count(*)::int as n from ${t.deps.db(table)} where profile_id = ${a.id}`
    )[0]!.n
  expect([await count('quest_credits'), await count('badges')]).toEqual([1, 1])

  await t.send('DELETE', '/me', undefined, a.token)

  expect([await count('quest_credits'), await count('badges')]).toEqual([0, 0])
})

test('a failed write while a handshake completes undoes the whole completion, and a new confirm completes it', async () => {
  const t = setup()
  const [a, b] = await Promise.all([t.user(), t.user()])
  const roomId = await t.room([
    [a, wallet()],
    [b, wallet([['wif', 'diamond']])],
  ])
  const handshakeId = await t.start(roomId, a, b)
  await t.confirm(handshakeId, a)
  await t.deps.db`alter table badges rename to badges_away`

  expect(
    (await t.send('POST', `/handshakes/${handshakeId}/confirm`, { txSignature: signature() }, b.token)).status,
  ).toBe(500)
  const [handshake] = await t.deps.db`select status, signature_b from handshakes`
  expect(handshake).toEqual({ status: 'waiting', signature_b: null })
  const [{ n }] = await t.deps.db`select count(*)::int as n from quest_credits`
  expect(n).toBe(0)
  expect(t.messages(a)).toEqual([])
  await t.deps.db`alter table badges_away rename to badges`

  expect(await t.confirm(handshakeId, b)).toEqual({ status: 'complete' })
  expect(
    t.sent
      .filter(({ profileId }) => profileId === a.id)
      .map(({ message }) => message.t)
      .slice(-3),
  ).toEqual(['handshake', 'quest', 'quest'])
  expect(await t.quests(roomId, a)).toMatchObject({ 'diamond-hand': 1, 'five-hands': 1 })
  expect(await t.badges(a)).toEqual(['first-handshake', 'met-diamond-hand'])
  expect(await t.badges(b)).toEqual(['first-handshake'])
  expect(await t.confirm(handshakeId, a)).toEqual({ status: 'complete' })
  expect(t.messages(a)).toHaveLength(2)
})

test('a handshake that completes while the room recounts still counts the top token that the room shows', async () => {
  const t = setup()
  const [a, b, c, d, e] = await Promise.all([t.user(), t.user(), t.user(), t.user(), t.user()])
  const wif = wallet([['wif', 'rock']])
  const roomId = await t.room([
    [a, wallet()],
    [b, wif],
    [c, wif],
    [d, wif],
    [e, wallet()],
  ])
  const handshakeId = await t.start(roomId, a, b)
  await t.confirm(handshakeId, a)
  await t.privacy(e, 'open')

  await t.confirm(handshakeId, b)

  expect(await t.quests(roomId, a)).toMatchObject({ 'top-token': 1 })
})

test('an account delete keeps the progress of the other side, and its rows no longer name the deleted profile', async () => {
  const t = setup()
  const [a, b] = await Promise.all([t.user(), t.user()])
  const roomId = await t.room([
    [a, wallet()],
    [b, wallet()],
  ])
  await t.shake(roomId, a, b)

  expect((await t.send('DELETE', '/me', undefined, b.token)).status).toBe(204)

  expect(await t.quests(roomId, a)).toMatchObject({ 'five-hands': 1 })
  const [{ n }] = await t.deps.db`select count(*)::int as n from quest_credits where other_profile_id = ${b.id}`
  expect(n).toBe(0)
})

test('a second call for a handshake that already counted changes nothing and sends nothing', async () => {
  const t = setup()
  const [a, b] = await Promise.all([t.user(), t.user()])
  const roomId = await t.room([
    [a, wallet()],
    [b, wallet([['wif', 'diamond']])],
  ])
  const handshakeId = await t.shake(roomId, a, b)
  const [row] = await t.deps.db<{ id: string; room_id: string; profile_a: string; profile_b: string }[]>`
    select id, room_id, profile_a, profile_b from handshakes where id = ${handshakeId}`

  expect(await t.deps.write((tx) => createQuests(t.deps).onHandshake(tx, row!))).toEqual([])
  expect(await t.quests(roomId, a)).toMatchObject({ 'diamond-hand': 1, 'five-hands': 1 })
  const [{ n }] = await t.deps.db`select count(*)::int as n from quest_credits`
  expect(n).toBe(3)
})

test('a wallet badge for a profile that is gone is skipped, not a foreign key error', async () => {
  const deps = makeDeps({ now: () => START })
  const quests = createQuests(deps)
  const held = [{ ...holding('bonkmint'), dipBuyer: true }]
  const badges = await quests.badges('deleted-profile', 'ready', held)
  expect(badges).toEqual([])
})

test('a card read takes the write lock only when a wallet badge is due', async () => {
  const deps = makeDeps({ now: () => START })
  let writes = 0
  const quests = createQuests({
    ...deps,
    write: (run) => {
      writes++
      return deps.write(run)
    },
  })
  const [user] = await deps.db<{ id: string }[]>`
    insert into profiles (id, address, created_at) values ('p1', 'addr-p1', ${new Date(START).toISOString()}) returning id`
  const held = [{ ...holding('bonkmint'), dipBuyer: true }]
  expect(await quests.badges(user!.id, 'pending', held)).toEqual([])
  expect(writes).toBe(0)
  expect((await quests.badges(user!.id, 'ready', held)).map((badge) => badge.id)).toEqual(['dip-buyer'])
  expect(writes).toBe(1)
  expect((await quests.badges(user!.id, 'ready', held)).map((badge) => badge.id)).toEqual(['dip-buyer'])
  expect(writes).toBe(1)
})

test('a handshake that completed while one side was out of the room counts once both are back', async () => {
  const t = setup()
  const [a, b, c] = await Promise.all([t.user(), t.user(), t.user()])
  const roomId = await t.room([
    [a, wallet([['bonk', 'rock']])],
    [b, wallet([['wif', 'diamond']])],
    [c, wallet()],
  ])
  const handshakeId = await t.start(roomId, a, b)
  // A restart or a heartbeat gap: the server has `a` out of the room while it confirms.
  await t.send('POST', `/rooms/${roomId}/leave`, undefined, a.token)
  await t.confirm(handshakeId, a)
  expect(await t.confirm(handshakeId, b)).toEqual({ status: 'complete' })
  expect(await t.quests(roomId, a)).toMatchObject({ 'diamond-hand': 0, 'five-hands': 0 })
  expect(await t.quests(roomId, b)).toMatchObject({ 'five-hands': 0 })

  await t.send('POST', `/rooms/${roomId}/join`, { ...GOOD_FIX, preset: 'social' }, a.token)
  await flush()

  expect(await t.quests(roomId, a)).toMatchObject({ 'diamond-hand': 1, 'five-hands': 1 })
  expect(await t.quests(roomId, b)).toMatchObject({ 'diamond-hand': 0, 'five-hands': 1 })
  expect(await t.badges(a)).toEqual(['first-handshake', 'met-diamond-hand'])
  // A second read counts nothing twice.
  expect(await t.quests(roomId, a)).toMatchObject({ 'diamond-hand': 1, 'five-hands': 1 })
  const [{ n }] = await t.deps.db`select count(*)::int as n from quest_credits where profile_id = ${a.id}`
  expect(n).toBe(2)
})
