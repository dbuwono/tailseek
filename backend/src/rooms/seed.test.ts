import type { Database } from 'bun:sqlite'
import { getAddressDecoder } from '@solana/kit'
import { distanceM } from '@tailseek/sdk'
import { expect, spyOn, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { loadEnv } from '../env'
import { makeDeps } from '../test-deps'
import { seedDemo, wipeDemo } from './seed'

const START = Date.parse('2026-12-09T10:00:00Z')
const DAY = 86_400_000
const POINT = { lat: -6.2, lng: 106.8166 }
const SIG = '5'.repeat(87)
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'

/** A fresh server with the demo crew on (a restart can turn it off), a clock the test moves, and a devnet that counts every memo check. */
function setup() {
  const state = { clock: START, memoChecks: 0 }
  /** A new process over the given database: a fresh live registry, as after a restart. */
  const boot = (db?: Database, crew = true) => {
    const deps = makeDeps({
      now: () => state.clock,
      env: loadEnv({ COINGECKO_API_KEY: 'test-key', ...(crew ? { DEMO_CREW: '1' } : {}) }),
      memos: async () => (state.memoChecks++, 'ok'),
      ...(db ? { db } : {}),
    })
    return { deps, app: createApp(deps) }
  }
  let { deps, app } = boot()
  const get = async (path: string, who?: { token: string }) =>
    (await app.request(path, { headers: who ? { authorization: `Bearer ${who.token}` } : {} })).json()
  const user = (verified = false) => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    deps.db.run('insert into profiles (id, address, sgt_mint, preset, created_at) values (?, ?, ?, ?, ?)', [
      id,
      address,
      verified ? `mint-${id}` : null,
      'social',
      'now',
    ])
    return { id, address, token: createSession(deps.db, id, state.clock) }
  }
  /** A public room with the given host, as `POST /rooms` stores it. */
  const room = (hostId: string) => {
    const id = crypto.randomUUID().replaceAll('-', '')
    deps.db.run(
      `insert into rooms (id, host_profile_id, name, lat, lng, radius_m, is_public, created_at, closes_at)
       values (?, ?, 'Solana meetup', ?, ?, 100, 1, ?, ?)`,
      [
        id,
        hostId,
        POINT.lat,
        POINT.lng,
        new Date(state.clock).toISOString(),
        new Date(state.clock + DAY).toISOString(),
      ],
    )
    return id
  }
  const seed = (forAddress: string | null = null) => seedDemo(deps, POINT, forAddress)
  return {
    state,
    get deps() {
      return deps
    },
    get app() {
      return app
    },
    restart: (crew = true) => ({ deps, app } = boot(deps.db, crew)),
    get,
    user,
    room,
    seed,
  }
}

const count = (db: Database, table: string) => (db.query(`select count(*) as n from ${table}`).get() as { n: number }).n
const COUNTED = ['profiles', 'rooms', 'room_visits', 'waves', 'handshakes', 'badges'] as const

/** Every row of every table, by table, to show that a wipe leaves the real rows exactly as they were. */
function dump(db: Database) {
  const tables = db
    .query("select name from sqlite_master where type = 'table' and name != 'sqlite_sequence' order by name")
    .all() as { name: string }[]
  return Object.fromEntries(
    tables.map(({ name }) => [name, db.query(`select * from ${name} order by rowid`).all()] as const),
  )
}

test('the seed is idempotent: a second run and a restart add no row, seat every crew again and renew the window', () => {
  const t = setup()
  const me = t.user()
  const ids = t.seed(me.address)
  const counts = () => Object.fromEntries(COUNTED.map((table) => [table, count(t.deps.db, table)]))
  const first = counts()
  expect(first).toEqual({ profiles: 17, rooms: 4, room_visits: 19, waves: 4, handshakes: 4, badges: 4 })
  const rooms = t.deps.db.query('select * from rooms').all() as {
    id: string
    name: string
    description: string | null
    lat: number
    lng: number
    is_public: number
    demo: number
    closes_at: string
  }[]
  expect(new Set(rooms.map((room) => room.name)).size).toBe(4)
  for (const room of rooms) {
    expect(room).toMatchObject({ is_public: 1, demo: 1, closes_at: new Date(START + 7 * DAY).toISOString() })
    expect(room.name).toStartWith('DEMO · ')
    expect(room.description?.length).toBeGreaterThan(20)
    expect(distanceM(POINT, room)).toBeLessThan(2_000)
    expect(t.deps.live.count(room.id)).toBe(4)
  }
  expect(count(t.deps.db, 'profiles') - 1).toBe(
    (t.deps.db.query('select count(*) as n from profiles where demo = 1').get() as { n: number }).n,
  )

  expect(t.seed(me.address)).toEqual(ids)
  expect(counts()).toEqual(first)
  for (const id of ids) expect(t.deps.live.count(id)).toBe(4)

  t.state.clock += DAY
  t.restart()
  for (const id of ids) expect(t.deps.live.count(id)).toBe(0)
  expect(t.seed(me.address)).toEqual(ids)
  expect(counts()).toEqual(first)
  for (const id of ids) expect(t.deps.live.count(id)).toBe(4)
  expect(t.deps.db.query('select name, description from rooms order by id').all()).toEqual(
    rooms.toSorted((a, b) => (a.id < b.id ? -1 : 1)).map(({ name, description }) => ({ name, description })),
  )
  const window = t.deps.db.query('select distinct closes_at from rooms').all()
  expect(window).toEqual([{ closes_at: new Date(START + 8 * DAY).toISOString() }])
})

test('without a profile for DEMO_SEED_FOR the seed makes the rooms only, and says so', () => {
  const t = setup()
  const warn = spyOn(console, 'warn').mockImplementation(() => {})
  try {
    t.seed(getAddressDecoder().decode(new Uint8Array(32).fill(7)))
    expect(warn).toHaveBeenCalledWith('demo seed: DEMO_SEED_FOR has no profile yet. Sign in once, then restart.')
  } finally {
    warn.mockRestore()
  }
  expect(count(t.deps.db, 'rooms')).toBe(4)
  expect(count(t.deps.db, 'handshakes')).toBe(0)
})

test('the crew flag shows the seeded rooms and their top tokens, flagged, and leaves real rooms as they were', async () => {
  const t = setup()
  const host = t.user(true)
  const real = t.room(host.id)
  const unverified = t.room(t.user().id)
  const ids = t.seed()
  await Bun.sleep(0)
  t.deps.live.sweep()
  for (const id of ids) {
    const { data } = t.deps.db.query('select data from room_snapshots where room_id = ?').get(id) as { data: string }
    const bag = JSON.parse(data).sharedBag as { token: string; holders: number }[]
    expect(bag[0]).toMatchObject({ token: BONK, holders: 4 })
    expect(bag.filter((token) => token.holders >= 3).length).toBeGreaterThanOrEqual(2)
  }
  const bbox = `?bbox=${POINT.lng - 0.05},${POINT.lat - 0.05},${POINT.lng + 0.05},${POINT.lat + 0.05}`
  const realRoom = {
    id: real,
    name: 'Solana meetup',
    description: null,
    lat: POINT.lat,
    lng: POINT.lng,
    radiusM: 100,
    memberCount: 0,
  }

  for (const path of ['/rooms/public', `/rooms/public${bbox}`]) {
    const { rooms } = await t.get(path)
    expect(rooms).toHaveLength(5)
    expect(rooms).toContainEqual(realRoom)
    expect(rooms.map((room: { id: string }) => room.id)).not.toContain(unverified)
    for (const room of rooms.filter((room: { id: string }) => room.id !== real))
      expect(room).toMatchObject({ demo: true, memberCount: 4 })
  }
  const top = await t.get('/explore/top-tokens')
  expect(top.demo).toBe(true)
  expect(top.tokens[0]).toMatchObject({ symbol: 'BONK', events: 4, holders: 16 })
  expect(top.tokens.map((token: { symbol: string }) => token.symbol).sort()).toEqual(
    ['BONK', 'JTO', 'JUP', 'POPCAT', 'PYTH', 'WIF'].sort(),
  )
  expect((await t.app.request(`/rooms/${ids[0]}/public`)).status).toBe(200)

  t.restart(false)
  for (const path of ['/rooms/public', `/rooms/public${bbox}`]) expect((await t.get(path)).rooms).toEqual([realRoom])
  expect(await t.get('/explore/top-tokens')).toEqual({ tokens: [], since: new Date(START - 7 * DAY).toISOString() })
  expect((await t.app.request(`/rooms/${ids[0]}/public`)).status).toBe(404)
})

test('a seeded handshake carries demo:<id> on both sides: no explorer link, no devnet check, and its screens fill', async () => {
  const t = setup()
  const me = t.user()
  const ids = t.seed(me.address)
  await Bun.sleep(0)
  t.deps.live.sweep()
  const rows = t.deps.db.query('select id, signature_a, signature_b, status from handshakes').all() as {
    id: string
    signature_a: string
    signature_b: string
    status: string
  }[]
  for (const row of rows)
    expect(row).toEqual({
      id: row.id,
      signature_a: `demo:${row.id}`,
      signature_b: `demo:${row.id}`,
      status: 'complete',
    })

  const { people } = await t.get('/me/network', me)
  expect(people).toHaveLength(4)
  for (const person of people) {
    expect(person.demo).toBe(true)
    for (const handshake of person.handshakes) expect(handshake).toMatchObject({ signature: null })
  }
  const confirm = await t.app.request(`/handshakes/${rows[0]!.id}/confirm`, {
    method: 'POST',
    headers: { authorization: `Bearer ${me.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ txSignature: SIG }),
  })
  expect(await confirm.json()).toEqual({ status: 'complete' })
  expect(t.state.memoChecks).toBe(0)
  expect(t.deps.db.query('select 1 from handshakes where ? in (signature_a, signature_b)').get(SIG)).toBeNull()

  const { items } = await t.get('/feed', me)
  expect(items.length).toBeGreaterThan(0)
  for (const item of items) expect(item.actor.demo).toBe(true)
  const recap = await t.get(`/rooms/${ids[1]}/recap`, me)
  expect(recap).toMatchObject({ handshakes: 2, peakMembers: 4 })
  expect(recap.you.met).toHaveLength(2)
  expect((await t.get(`/profiles/${people[0].address}`, me)).inNetwork).toBe(true)
})

test('the wipe deletes every demo row and its links, and leaves every real row, a demo crew room included', async () => {
  const t = setup()
  const { db } = t.deps
  const a = t.user(true)
  const b = t.user()
  const real = t.room(a.id)
  const now = new Date(START).toISOString()
  db.run("insert into room_visits values (?, ?, ?, 'social'), (?, ?, ?, 'social')", [a.id, real, now, b.id, real, now])
  db.run("insert into waves values ('w1', ?, ?, ?, 'accepted', ?)", [real, a.id, b.id, now])
  db.run("insert into handshakes values ('h1', 'w1', ?, ?, ?, 's', 'm', ?, null, 'waiting', ?)", [
    real,
    a.id,
    b.id,
    SIG,
    now,
  ])
  db.run("insert into quest_credits values (?, ?, 'five-hands', ?, ?)", [a.id, real, b.id, now])
  db.run("insert into badges values (?, 'first-handshake', ?)", [a.id, now])
  db.run("insert into room_snapshots values (?, ?, '{}')", [real, now])
  db.run('insert into blocks values (?, ?, ?)', [b.id, a.address, now])
  db.run("insert into reports (reporter_profile_id, target_address, reason, created_at) values (?, ?, 'spam', ?)", [
    b.id,
    a.address,
    now,
  ])
  const [low, high] = [a.id, b.id].sort()
  db.run('insert into dm_threads (id, profile_low, profile_high) values (1, ?, ?)', [low, high])
  db.run("insert into dm_messages (thread_id, sender_id, client_id, body, created_at) values (1, ?, 'c1', 'hi', ?)", [
    a.id,
    now,
  ])
  db.run("insert into wallet_metrics_cache values (?, 'ready', '{}', ?)", [a.address, now])
  // A real host's room that `POST /rooms/:id/demo-crew` made a demo room, with a real attendee and its rows.
  const crewRoom = t.room(a.id)
  db.run('update rooms set demo = 1 where id = ?', [crewRoom])
  db.run("insert into room_visits values (?, ?, ?, 'social'), (?, ?, ?, 'open')", [
    a.id,
    crewRoom,
    now,
    b.id,
    crewRoom,
    now,
  ])
  db.run("insert into waves values ('w2', ?, ?, ?, 'accepted', ?)", [crewRoom, b.id, a.id, now])
  db.run("insert into handshakes values ('h2', 'w2', ?, ?, ?, 's', 'm', ?, null, 'waiting', ?)", [
    crewRoom,
    b.id,
    a.id,
    '4'.repeat(87),
    now,
  ])
  db.run("insert into quest_credits values (?, ?, 'five-hands', ?, ?)", [b.id, crewRoom, a.id, now])
  db.run("insert into room_snapshots values (?, ?, '{}')", [crewRoom, now])
  db.run(
    "insert into reports (reporter_profile_id, target_address, room_id, reason, created_at) values (?, ?, ?, 'x', ?)",
    [a.id, b.address, crewRoom, now],
  )
  const before = dump(db)

  // Its crew, as the route writes it, and a handshake of the real attendee with one of them.
  const crewId = crypto.randomUUID()
  db.run(
    "insert into profiles (id, address, skr_name, preset, demo, created_at) values (?, ?, 'kai.demo', 'open', 1, ?)",
    [crewId, getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32))), now],
  )
  db.run("insert into room_visits values (?, ?, ?, 'open')", [crewId, crewRoom, now])
  db.run("insert into waves values ('w3', ?, ?, ?, 'accepted', ?)", [crewRoom, crewId, b.id, now])
  db.run("insert into handshakes values ('h3', 'w3', ?, ?, ?, 's', 'm', 'demo:h3', ?, 'complete', ?)", [
    crewRoom,
    crewId,
    b.id,
    '3'.repeat(87),
    now,
  ])
  db.run("insert into quest_credits values (?, ?, 'top-token', ?, ?)", [b.id, crewRoom, crewId, now])

  const ids = t.seed(a.address)
  await Bun.sleep(0)
  t.deps.live.sweep()
  const demo = db.query('select id, address from profiles where demo = 1 limit 1').get() as {
    id: string
    address: string
  }
  db.run('insert into blocks values (?, ?, ?)', [a.id, demo.address, now])
  db.run(
    "insert into reports (reporter_profile_id, target_address, room_id, reason, created_at) values (?, ?, ?, 'x', ?)",
    [a.id, demo.address, ids[0], now],
  )
  db.run("insert into quest_credits values (?, ?, 'top-token', ?, ?)", [a.id, ids[1], demo.id, now])
  const [dLow, dHigh] = [a.id, demo.id].sort()
  db.run('insert into dm_threads (id, profile_low, profile_high) values (2, ?, ?)', [dLow, dHigh])
  db.run(
    "insert into dm_messages (thread_id, sender_id, client_id, body, created_at) values (2, ?, 'c1', 'gm', ?), (2, ?, 'demo-1', 'gm!', ?)",
    [a.id, now, demo.id, now],
  )
  expect(count(db, 'room_snapshots')).toBe(6)

  const wiped = wipeDemo(db)
  expect(wiped).toMatchObject({
    profiles: 17,
    rooms: 4,
    handshakes: 5,
    waves: 5,
    room_visits: 20,
    room_snapshots: 4,
    badges: 4,
    quest_credits: 2,
    blocks: 1,
    reports: 1,
    dm_threads: 1,
    dm_messages: 2,
  })
  expect(dump(db)).toEqual(before)
  expect(wipeDemo(db)).toEqual(Object.fromEntries(Object.keys(wiped).map((table) => [table, 0])))
})
