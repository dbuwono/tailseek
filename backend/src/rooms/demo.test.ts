import { getAddressDecoder, isAddress } from '@solana/kit'
import type { WsServerMessage } from '@tailseek/sdk'
import type { Database } from 'bun:sqlite'
import { expect, spyOn, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { loadEnv } from '../env'
import { createCoinGecko } from '../metrics/coingecko'
import { DEMO_WALLETS } from '../metrics/demo'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-09T10:00:00Z')
const CENTER = { lat: -6.2, lng: 106.8166 }
const GOOD_FIX = { lat: -6.19991, lng: 106.8166, accuracyM: 10, mocked: false }
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const SIG = '5'.repeat(87)

/**
 * A fresh app with the demo crew on (unless `on` is false), a clock the test moves, timers the test runs, a devnet
 * where every memo checks out, and a CoinGecko that fails and keeps every URL it was asked.
 */
function setup(on = true) {
  const state = { clock: START }
  const urls: string[] = []
  const timers: { run: () => void; ms: number }[] = []
  const coingecko = createCoinGecko({
    apiKey: 'test-key',
    fetch: async (input) => {
      urls.push(String(input))
      return new Response('{}', { status: 500 })
    },
  })
  const sent: { profileId: string; message: WsServerMessage }[] = []
  /** A new process over the given database: a fresh hub and live registry, as after a restart. */
  const boot = (db?: Database) => {
    const deps = makeDeps({
      now: () => state.clock,
      coingecko,
      env: loadEnv({ COINGECKO_API_KEY: 'test-key', ...(on ? { DEMO_CREW: '1' } : {}) }),
      memos: async () => 'ok',
      later: (run, ms) => void timers.push({ run, ms }),
      ...(db ? { db } : {}),
    })
    const hubSend = deps.hub.send
    deps.hub.send = (profileId, message) => {
      sent.push({ profileId, message })
      hubSend(profileId, message)
    }
    return { deps, app: createApp(deps) }
  }
  let { deps, app } = boot()
  const restart = () => ({ deps, app } = boot(deps.db))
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
  const get = async (path: string, who?: { token: string }) => (await send('GET', path, undefined, who?.token)).json()
  const user = (verified = false) => {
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
  const crew = (roomId: string, who: { token: string }) =>
    send('POST', `/rooms/${roomId}/demo-crew`, undefined, who.token)
  /** Runs the timers of `ms` that are due, as if that much time went by. */
  const run = (ms: number) => {
    for (const timer of timers.splice(0).filter((timer) => timer.ms === ms || (timers.push(timer), false))) timer.run()
  }
  const messages = (who: { id: string }, t: WsServerMessage['t']) =>
    sent.filter(({ profileId, message }) => profileId === who.id && message.t === t).map(({ message }) => message)
  /** A member of a room with the crew added, and the crew's addresses. */
  const solo = async (preset = 'social', isPublic = false) => {
    const me = user(isPublic)
    const roomId = await room(me, isPublic)
    await join(roomId, me, preset)
    const { members } = (await (await crew(roomId, me)).json()) as { members: string[] }
    return { me, roomId, members }
  }
  return {
    state,
    get deps() {
      return deps
    },
    restart,
    urls,
    timers,
    send,
    get,
    user,
    room,
    join,
    crew,
    run,
    messages,
    solo,
  }
}

const errorOf = async (response: Response) => [response.status, (await response.json()).error]

/** A demo person waves back, the caller starts the handshake and confirms it with its own memo only. */
async function shake(t: ReturnType<typeof setup>, me: { token: string }, roomId: string, to: string, sig = SIG) {
  const { waveId } = await (await t.send('POST', `/rooms/${roomId}/waves`, { to }, me.token)).json()
  t.run(2_000)
  const { handshakeId } = await (await t.send('POST', '/handshakes', { waveId }, me.token)).json()
  const confirmed = await t.send('POST', `/handshakes/${handshakeId}/confirm`, { txSignature: sig }, me.token)
  return { handshakeId: handshakeId as string, status: (await confirmed.json()).status }
}

test('GET /config tells whether the demo crew is on', async () => {
  expect(await setup(true).get('/config')).toEqual({ demoCrew: true })
  expect(await setup(false).get('/config')).toEqual({ demoCrew: false })
})

test('with the feature off the route answers 404 and adds nobody', async () => {
  const t = setup(false)
  const me = t.user()
  const roomId = await t.room(me)
  await t.join(roomId, me)
  expect(await errorOf(await t.crew(roomId, me))).toEqual([404, 'not_found'])
  expect(t.deps.live.count(roomId)).toBe(1)
})

test('only the host, in the open room, adds a crew: else 404', async () => {
  const t = setup()
  const host = t.user()
  const roomId = await t.room(host)
  expect(await errorOf(await t.crew(roomId, host))).toEqual([404, 'not_found'])
  expect(await errorOf(await t.crew('nope', host))).toEqual([404, 'not_found'])
  await t.join(roomId, host)
  const guest = t.user()
  await t.join(roomId, guest)
  expect(await errorOf(await t.crew(roomId, guest))).toEqual([404, 'not_found'])
  expect(t.deps.live.count(roomId)).toBe(2)
  await t.send('POST', `/rooms/${roomId}/close`, undefined, host.token)
  expect(await errorOf(await t.crew(roomId, host))).toEqual([404, 'not_found'])
  expect(await errorOf(await t.send('POST', `/rooms/${roomId}/demo-crew`))).toEqual([401, 'unauthorized'])
})

test('three fresh demo people join once per room; a second call answers the same crew', async () => {
  const t = setup()
  const { me, roomId, members } = await t.solo()
  expect(members).toHaveLength(3)
  expect(await (await t.crew(roomId, me)).json()).toEqual({ members })
  const rows = t.deps.db.query('select * from profiles where demo = 1').all() as Record<string, unknown>[]
  expect(rows).toHaveLength(3)
  for (const row of rows) {
    expect(Object.keys(DEMO_WALLETS)).toContain(row.skr_name as string)
    expect(row).toMatchObject({ preset: 'open', sgt_mint: null })
    expect(isAddress(row.address as string)).toBe(true)
  }
  expect(new Set(rows.map((row) => row.skr_name)).size).toBe(3)
  expect(t.deps.db.query('select demo from rooms where id = ?').get(roomId)).toEqual({ demo: 1 })
  expect(t.deps.live.count(roomId)).toBe(4)
  expect(t.timers.filter((timer) => timer.ms === 8_000)).toHaveLength(1)
})

test('the crew shows in the room with demo: true and fixed holdings, without any CoinGecko call for them', async () => {
  const t = setup()
  const { me, roomId, members } = await t.solo()
  await Bun.sleep(150)
  const room = t.messages(me, 'room').at(-1) as Extract<WsServerMessage, { t: 'room' }>
  expect(room.members.map((member) => [member.address, member.demo]).sort()).toEqual(
    members.map((address) => [address, true]).sort(),
  )
  const card = await t.get(`/rooms/${roomId}/members/${members[0]}`, me)
  expect(card.demo).toBe(true)
  expect(card.holdings.map((holding: { token: string }) => holding.token)).toContain(BONK)
  expect(t.urls.filter((url) => members.some((address) => url.includes(address)))).toEqual([])
})

test('the crew stays through the stale sweep, never pins, and leaves when the room closes', async () => {
  const t = setup()
  const { me, roomId, members } = await t.solo()
  t.state.clock += 6 * 60_000
  t.deps.live.sweep()
  expect(t.deps.live.count(roomId)).toBe(3)
  expect(members.every((address) => t.deps.live.view(roomId, me.id, address).inRoom === false)).toBe(true)
  await t.join(roomId, me)
  expect(t.messages(me, 'pin')).toEqual([])
  t.deps.live.sweep()
  expect(t.deps.live.aggregates(roomId).sharedBag.map((token) => token.token)).toContain(BONK)
  await t.send('POST', `/rooms/${roomId}/close`, undefined, me.token)
  expect(t.deps.live.count(roomId)).toBe(0)
})

test('a wave to a demo person is accepted after 2 s', async () => {
  const t = setup()
  const { me, roomId, members } = await t.solo()
  const { waveId, status } = await (await t.send('POST', `/rooms/${roomId}/waves`, { to: members[0] }, me.token)).json()
  expect(status).toBe('pending')
  expect(t.messages(me, 'wave_accepted')).toEqual([])
  t.run(2_000)
  expect(t.messages(me, 'wave_accepted')).toEqual([
    { t: 'wave_accepted', waveId, contact: expect.objectContaining({ address: members[0] }) },
  ])
})

test('about 8 s after joining, one demo person waves at the caller, who can accept it', async () => {
  const t = setup()
  const { me, members } = await t.solo()
  expect(t.messages(me, 'wave')).toEqual([])
  t.run(8_000)
  const [wave] = t.messages(me, 'wave') as Extract<WsServerMessage, { t: 'wave' }>[]
  expect(members).toContain(wave!.from)
  const accepted = await t.send('POST', `/waves/${wave!.waveId}/accept`, undefined, me.token)
  expect((await accepted.json()).contact.address).toBe(wave!.from)
})

test('no demo wave to a Ghost, who sees no card and sends no wave', async () => {
  const t = setup()
  const { me } = await t.solo('ghost')
  t.run(8_000)
  expect(t.messages(me, 'wave')).toEqual([])
})

test('a handshake with a demo person completes on the real memo alone, and the quests fire', async () => {
  const t = setup()
  const { me, roomId, members } = await t.solo()
  t.deps.live.sweep()
  const { handshakeId, status } = await shake(t, me, roomId, members[0]!)
  expect(status).toBe('complete')
  const row = t.deps.db.query('select signature_a, signature_b, status from handshakes where id = ?').get(handshakeId)
  expect(row).toEqual({ signature_a: SIG, signature_b: `demo:${handshakeId}`, status: 'complete' })
  const quests = t.messages(me, 'quest').map((message) => (message as { questId: string }).questId)
  expect(quests).toEqual(expect.arrayContaining(['top-token', 'five-hands']))
  const badges = t.deps.db.query('select badge_id from badges where profile_id = ?').all(me.id)
  expect(badges).toContainEqual({ badge_id: 'first-handshake' })
})

test('a demo room is listed flagged while the crew is on, and left out of the public list and top tokens once off', async () => {
  const t = setup()
  const { roomId } = await t.solo('social', true)
  const other = t.user(true)
  const listed = await t.room(other, true)
  t.deps.live.sweep()
  await Bun.sleep(150)
  expect(t.deps.db.query('select 1 from room_snapshots where room_id = ?').get(roomId)).not.toBeNull()
  const { rooms } = await t.get('/rooms/public')
  const flags = new Map(rooms.map((room: { id: string; demo?: true }) => [room.id, room.demo]))
  expect(flags).toEqual(
    new Map([
      [listed, undefined],
      [roomId, true],
    ]),
  )
  expect((await t.send('GET', `/rooms/${roomId}/public`)).status).toBe(200)
  t.deps.env.demoCrew = false
  expect((await t.get('/rooms/public')).rooms.map((room: { id: string }) => room.id)).toEqual([listed])
  expect((await t.get('/explore/top-tokens')).tokens).toEqual([])
  expect(await errorOf(await t.send('GET', `/rooms/${roomId}/public`))).toEqual([404, 'not_found'])
})

test('a demo person carries demo: true in the network, feed, recap and profile', async () => {
  const t = setup()
  const { me, roomId, members } = await t.solo()
  t.deps.live.sweep()
  await shake(t, me, roomId, members[0]!)
  const [person] = (await t.get('/me/network', me)).people
  expect(person).toMatchObject({ address: members[0], demo: true })
  const { items } = await t.get('/feed', me)
  expect(items.length).toBeGreaterThan(0)
  for (const item of items) expect(item.actor).toMatchObject({ address: members[0], demo: true })
  expect((await t.get(`/rooms/${roomId}/recap`, me)).you.met).toEqual([
    expect.objectContaining({ address: members[0], demo: true }),
  ])
  const profile = await t.get(`/profiles/${members[0]}`, me)
  expect(profile).toMatchObject({ address: members[0], demo: true, inNetwork: true })
  expect(profile.card.metricsStatus).toBe('ready')
  expect(profile.card.holdings.map((holding: { token: string }) => holding.token)).toContain(BONK)
})

test('a demo person carries demo: true in the contact, the leaderboard and the top handshaker', async () => {
  const t = setup()
  const { me, roomId, members } = await t.solo()
  const other = t.user()
  await t.join(roomId, other)
  await shake(t, me, roomId, members[0]!)
  await shake(t, other, roomId, members[0]!, '4'.repeat(87))
  const [accepted] = t.messages(me, 'wave_accepted') as Extract<WsServerMessage, { t: 'wave_accepted' }>[]
  expect(accepted!.contact).toMatchObject({ address: members[0], demo: true })
  const board = (await t.get(`/rooms/${roomId}/leaderboard`, me)).handshakes as { address: string; demo: boolean }[]
  expect(board.map((row) => [row.address, row.demo]).sort()).toEqual(
    [[me.address, false], [other.address, false], ...members.map((address) => [address, true])].sort(),
  )
  expect((await t.get(`/rooms/${roomId}/recap`, me)).topHandshaker).toMatchObject({
    address: members[0],
    handshakes: 2,
    demo: true,
  })
})

test('after a restart, the next call seats the same crew again, and a second call answers it too', async () => {
  const t = setup()
  const { me, roomId, members } = await t.solo()
  t.restart()
  expect(t.deps.live.count(roomId)).toBe(0)
  await t.join(roomId, me)
  expect(await (await t.crew(roomId, me)).json()).toEqual({ members })
  expect(t.deps.live.count(roomId)).toBe(4)
  for (const address of members) expect(t.deps.live.view(roomId, me.id, address).member?.demo).toBe(true)
  expect(await (await t.crew(roomId, me)).json()).toEqual({ members })
  expect(t.deps.live.count(roomId)).toBe(4)
  expect(t.deps.db.query('select count(*) as n from profiles where demo = 1').get()).toEqual({ n: 3 })
})

/**
 * A crew, with a pending wave of the caller to a demo person: the 2 s and the 8 s timer both wait. `change` happens
 * before they run; then nothing is sent, the wave still waits, no wave is added, and nothing is logged.
 */
async function timersAfter(
  change: (t: ReturnType<typeof setup>, me: { id: string; token: string }, roomId: string, crew: string[]) => unknown,
) {
  const t = setup()
  const { me, roomId, members } = await t.solo()
  await t.send('POST', `/rooms/${roomId}/waves`, { to: members[0] }, me.token)
  await change(t, me, roomId, members)
  const errors = spyOn(console, 'error')
  try {
    expect(() => {
      t.run(2_000)
      t.run(8_000)
    }).not.toThrow()
    expect(errors).not.toHaveBeenCalled()
  } finally {
    errors.mockRestore()
  }
  expect([...t.messages(me, 'wave'), ...t.messages(me, 'wave_accepted')]).toEqual([])
  expect(t.deps.db.query('select status from waves').all()).toEqual([{ status: 'pending' }])
}

test('the demo timers do nothing after the room closed', () =>
  timersAfter((t, me, roomId) => t.send('POST', `/rooms/${roomId}/close`, undefined, me.token)))

test('the demo timers do nothing after the real member left', () =>
  timersAfter((t, me, roomId) => t.send('POST', `/rooms/${roomId}/leave`, undefined, me.token)))

// Each of the crew is blocked, since an unblocked one may still wave first.
test('the demo timers do nothing after the real member blocked the demo people', () =>
  timersAfter(async (t, me, _roomId, crew) => {
    for (const address of crew) await t.send('POST', '/blocks', { address }, me.token)
  }))

test('the demo timers do nothing after the real member turned Ghost', () =>
  timersAfter((t, me, roomId) => t.join(roomId, me, 'ghost')))

test('the demo timers do nothing once DEMO_CREW is off', () =>
  timersAfter((t) => {
    t.deps.env.demoCrew = false
  }))
