import { getAddressDecoder } from '@solana/kit'
import { distanceM } from '@tailseek/sdk'
import { expect, spyOn, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import type { Sql } from '../db'
import { loadEnv } from '../env'
import { makeDeps } from '../test-deps'
import { seedDemo, wipeDemo } from './seed'

const START = Date.parse('2026-12-09T10:00:00Z')
const DAY = 86_400_000
const POINT = { lat: -6.2, lng: 106.8166 }
const SIG = '5'.repeat(87)

/** A fresh server with the demo crew on (a restart can turn it off), a clock the test moves, and a devnet that counts every memo check. */
function setup() {
  const state = { clock: START, memoChecks: 0 }
  /** A new process over the same database: a fresh live registry and task list, as after a restart. */
  const boot = (crew = true) => {
    const deps = makeDeps({
      now: () => state.clock,
      env: loadEnv({
        COINGECKO_API_KEY: 'test-key',
        DATABASE_URL: 'postgres://unused/tailseek_test',
        ...(crew ? { DEMO_CREW: '1' } : {}),
      }),
      memos: async () => (state.memoChecks++, 'ok'),
    })
    return { deps, app: createApp(deps) }
  }
  let { deps, app } = boot()
  const get = async (path: string, who?: { token: string }) =>
    (await app.request(path, { headers: who ? { authorization: `Bearer ${who.token}` } : {} })).json()
  const user = async (verified = false) => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    await deps.db`insert into profiles (id, address, sgt_mint, preset, created_at)
                  values (${id}, ${address}, ${verified ? `mint-${id}` : null}, 'social', 'now')`
    return { id, address, token: await createSession(deps.db, id, state.clock) }
  }
  /** A public room with the given host, as `POST /rooms` stores it. */
  const room = async (hostId: string) => {
    const id = crypto.randomUUID().replaceAll('-', '')
    await deps.db`
      insert into rooms (id, host_profile_id, name, lat, lng, radius_m, is_public, created_at, closes_at)
      values (${id}, ${hostId}, 'Solana meetup', ${POINT.lat}, ${POINT.lng}, 100, true,
              ${new Date(state.clock).toISOString()}, ${new Date(state.clock + DAY).toISOString()})`
    return id
  }
  const seed = (forAddress: string | null = null) => seedDemo(deps, POINT, forAddress)
  /** The sweep as the server runs it, between two waits for the background work: the seeded metrics before, the room records after. */
  const sweep = async () => {
    await deps.tasks.settle()
    await deps.live.sweep(deps.write)
    await deps.tasks.settle()
  }
  return {
    state,
    get deps() {
      return deps
    },
    get app() {
      return app
    },
    restart: (crew = true) => ({ deps, app } = boot(crew)),
    get,
    user,
    room,
    seed,
    sweep,
  }
}

const count = async (db: Sql, table: string) => {
  const [row] = await db<{ n: number }[]>`select count(*)::int as n from ${db(table)}`
  return row!.n
}
const COUNTED = ['profiles', 'rooms', 'room_visits', 'waves', 'handshakes', 'badges'] as const

/**
 * Every row of every table, by table, to show that a wipe leaves the real rows exactly as they were. Postgres has no
 * `rowid`: the rows are ordered by their own text, which is the same for the same row.
 */
async function dump(db: Sql) {
  const tables = await db<{ name: string }[]>`
    select relname as name from pg_class
    where relkind = 'r' and relnamespace = 'public'::regnamespace order by relname`
  return Object.fromEntries(
    await Promise.all(
      tables.map(
        async ({ name }) =>
          [name, Array.from(await db.unsafe(`select * from "${name}" order by "${name}"::text`))] as const,
      ),
    ),
  )
}

test('the seed is idempotent: a second run and a restart add no row, seat every crew again and renew the window', async () => {
  const t = setup()
  const me = await t.user()
  const ids = await t.seed(me.address)
  const counts = async () =>
    Object.fromEntries(await Promise.all(COUNTED.map(async (table) => [table, await count(t.deps.db, table)] as const)))
  const first = await counts()
  expect(first).toEqual({ profiles: 17, rooms: 4, room_visits: 19, waves: 4, handshakes: 4, badges: 4 })
  const rooms = await t.deps.db<
    {
      id: string
      name: string
      description: string | null
      lat: number
      lng: number
      is_public: boolean
      demo: boolean
      closes_at: Date
    }[]
  >`select * from rooms`
  expect(new Set(rooms.map((room) => room.name)).size).toBe(4)
  for (const room of rooms) {
    expect(room).toMatchObject({ is_public: true, demo: true, closes_at: new Date(START + 7 * DAY) })
    expect(room.name).toStartWith('DEMO · ')
    expect(room.description?.length).toBeGreaterThan(20)
    expect(distanceM(POINT, room)).toBeLessThan(2_000)
    expect(t.deps.live.count(room.id)).toBe(4)
  }
  expect((await count(t.deps.db, 'profiles')) - 1).toBe(
    (await t.deps.db<{ n: number }[]>`select count(*)::int as n from profiles where demo`)[0]!.n,
  )

  expect(await t.seed(me.address)).toEqual(ids)
  expect(await counts()).toEqual(first)
  for (const id of ids) expect(t.deps.live.count(id)).toBe(4)

  t.state.clock += DAY
  t.restart()
  for (const id of ids) expect(t.deps.live.count(id)).toBe(0)
  expect(await t.seed(me.address)).toEqual(ids)
  expect(await counts()).toEqual(first)
  for (const id of ids) expect(t.deps.live.count(id)).toBe(4)
  expect(await t.deps.db`select name, description from rooms order by id`).toEqual(
    rooms.toSorted((a, b) => (a.id < b.id ? -1 : 1)).map(({ name, description }) => ({ name, description })),
  )
  const window = await t.deps.db`select distinct closes_at from rooms`
  expect(window).toEqual([{ closes_at: new Date(START + 8 * DAY) }])
})

test('without a profile for DEMO_SEED_FOR the seed makes the rooms only, and says so', async () => {
  const t = setup()
  const warn = spyOn(console, 'warn').mockImplementation(() => {})
  try {
    await t.seed(getAddressDecoder().decode(new Uint8Array(32).fill(7)))
    expect(warn).toHaveBeenCalledWith('demo seed: DEMO_SEED_FOR has no profile yet. Sign in once, then restart.')
  } finally {
    warn.mockRestore()
  }
  expect(await count(t.deps.db, 'rooms')).toBe(4)
  expect(await count(t.deps.db, 'handshakes')).toBe(0)
})

test('the crew flag shows the seeded rooms and their top tokens, flagged, and leaves real rooms as they were', async () => {
  const t = setup()
  const host = await t.user(true)
  const real = await t.room(host.id)
  const unverified = await t.room((await t.user()).id)
  const ids = await t.seed()
  await t.sweep()
  const tops: string[] = []
  for (const id of ids) {
    const [row] = await t.deps.db<
      { data: { sharedBag: { symbol: string; holders: number }[] } }[]
    >`select data from room_snapshots where room_id = ${id}`
    const bag = row!.data.sharedBag
    tops.push(`${bag[0]!.symbol} ${bag[0]!.holders}`)
    expect(bag.filter((token) => token.holders >= 3).length).toBeGreaterThanOrEqual(2)
  }
  expect(tops).toEqual(['BONK 4', 'WIF 4', 'BONK 3', 'POPCAT 3'])
  const bbox = `?bbox=${POINT.lng - 0.05},${POINT.lat - 0.05},${POINT.lng + 0.05},${POINT.lat + 0.05}`
  const realRoom = {
    id: real,
    name: 'Solana meetup',
    description: null,
    lat: POINT.lat,
    lng: POINT.lng,
    radiusM: 100,
    memberCount: 0,
    topToken: null,
  }

  for (const path of ['/rooms/public', `/rooms/public${bbox}`]) {
    const { rooms } = await t.get(path)
    expect(rooms).toHaveLength(5)
    expect(rooms).toContainEqual(realRoom)
    expect(rooms.map((room: { id: string }) => room.id)).not.toContain(unverified)
    for (const room of rooms.filter((room: { id: string }) => room.id !== real))
      expect(room).toMatchObject({ demo: true, memberCount: 4 })
    const topOf = (id: string) => rooms.find((room: { id: string }) => room.id === id).topToken.symbol
    expect(ids.map(topOf)).toEqual(['BONK', 'WIF', 'BONK', 'POPCAT'])
  }
  const top = await t.get('/explore/top-tokens')
  expect(top.demo).toBe(true)
  expect(top.tokens[0]).toMatchObject({ symbol: 'BONK', events: 3, holders: 10 })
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
  const me = await t.user()
  const ids = await t.seed(me.address)
  await t.sweep()
  const rows = await t.deps.db<
    {
      id: string
      signature_a: string
      signature_b: string
      status: string
    }[]
  >`select id, signature_a, signature_b, status from handshakes`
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
  expect(await t.deps.db`select 1 from handshakes where ${SIG} in (signature_a, signature_b)`).toHaveLength(0)

  const { items } = await t.get('/feed', me)
  expect(items.length).toBeGreaterThan(0)
  for (const item of items) expect(item.actor.demo).toBe(true)
  const recap = await t.get(`/rooms/${ids[1]}/recap`, me)
  expect(recap).toMatchObject({ handshakes: 2, peakMembers: 4 })
  expect(recap.you.met).toHaveLength(2)
  expect((await t.get(`/profiles/${people[0].address}`, me)).inNetwork).toBe(true)
})

/**
 * The crew room is a real host's room that `POST /rooms/:id/demo-crew` made a demo room, with a real attendee and its
 * rows; its crew is written as the route writes it, with a handshake of the real attendee with one of them. The tasks
 * stop after the sweep, so no room record from a waiting timer lands in the middle of the wipe.
 */
test('the wipe deletes every demo row and its links, and leaves every real row, a demo crew room included', async () => {
  const t = setup()
  const { db } = t.deps
  const a = await t.user(true)
  const b = await t.user()
  const real = await t.room(a.id)
  const now = new Date(START).toISOString()
  await db`insert into room_visits values (${a.id}, ${real}, ${now}, 'social'), (${b.id}, ${real}, ${now}, 'social')`
  await db`insert into waves values ('w1', ${real}, ${a.id}, ${b.id}, 'accepted', ${now})`
  await db`insert into handshakes values ('h1', 'w1', ${real}, ${a.id}, ${b.id}, 's', 'm', ${SIG}, null, 'waiting', ${now})`
  await db`insert into quest_credits values (${a.id}, ${real}, 'five-hands', ${b.id}, ${now})`
  await db`insert into badges values (${a.id}, 'first-handshake', ${now})`
  await db`insert into room_snapshots values (${real}, ${now}, '{}')`
  await db`insert into blocks values (${b.id}, ${a.address}, ${now})`
  await db`insert into reports (reporter_profile_id, target_address, reason, created_at)
           values (${b.id}, ${a.address}, 'spam', ${now})`
  const [low, high] = [a.id, b.id].sort()
  const [thread] = await db<{ id: number }[]>`
    insert into dm_threads (profile_low, profile_high) values (${low}, ${high}) returning id`
  await db`insert into dm_messages (thread_id, sender_id, client_id, body, created_at)
           values (${thread!.id}, ${a.id}, 'c1', 'hi', ${now})`
  await db`insert into wallet_metrics_cache values (${a.address}, 'ready', '{}', ${now})`
  const crewRoom = await t.room(a.id)
  await db`update rooms set demo = true where id = ${crewRoom}`
  await db`insert into room_visits values (${a.id}, ${crewRoom}, ${now}, 'social'), (${b.id}, ${crewRoom}, ${now}, 'open')`
  await db`insert into waves values ('w2', ${crewRoom}, ${b.id}, ${a.id}, 'accepted', ${now})`
  await db`insert into handshakes values ('h2', 'w2', ${crewRoom}, ${b.id}, ${a.id}, 's', 'm', ${'4'.repeat(87)}, null, 'waiting', ${now})`
  await db`insert into quest_credits values (${b.id}, ${crewRoom}, 'five-hands', ${a.id}, ${now})`
  await db`insert into room_snapshots values (${crewRoom}, ${now}, '{}')`
  await db`insert into reports (reporter_profile_id, target_address, room_id, reason, created_at)
           values (${a.id}, ${b.address}, ${crewRoom}, 'x', ${now})`
  const before = await dump(db)

  const crewId = crypto.randomUUID()
  await db`insert into profiles (id, address, skr_name, preset, demo, created_at)
           values (${crewId}, ${getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))}, 'kai.demo', 'open', true, ${now})`
  await db`insert into room_visits values (${crewId}, ${crewRoom}, ${now}, 'open')`
  await db`insert into waves values ('w3', ${crewRoom}, ${crewId}, ${b.id}, 'accepted', ${now})`
  await db`insert into handshakes values ('h3', 'w3', ${crewRoom}, ${crewId}, ${b.id}, 's', 'm', 'demo:h3', ${'3'.repeat(87)}, 'complete', ${now})`
  await db`insert into quest_credits values (${b.id}, ${crewRoom}, 'top-token', ${crewId}, ${now})`

  const ids = await t.seed(a.address)
  await t.sweep()
  t.deps.tasks.stop()
  const [demo] = await db<{ id: string; address: string }[]>`select id, address from profiles where id = ${crewId}`
  await db`insert into blocks values (${a.id}, ${demo!.address}, ${now})`
  await db`insert into reports (reporter_profile_id, target_address, room_id, reason, created_at)
           values (${a.id}, ${demo!.address}, ${ids[0]}, 'x', ${now})`
  await db`insert into quest_credits values (${a.id}, ${ids[1]}, 'top-token', ${demo!.id}, ${now})`
  const [dLow, dHigh] = [a.id, demo!.id].sort()
  const [demoThread] = await db<{ id: number }[]>`
    insert into dm_threads (profile_low, profile_high) values (${dLow}, ${dHigh}) returning id`
  await db`insert into dm_messages (thread_id, sender_id, client_id, body, created_at)
           values (${demoThread!.id}, ${a.id}, 'c1', 'gm', ${now}), (${demoThread!.id}, ${demo!.id}, 'demo-1', 'gm!', ${now})`
  expect(await count(db, 'room_snapshots')).toBe(6)

  const wiped = await wipeDemo(t.deps.write)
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
  expect(await dump(db)).toEqual(before)
  expect(await wipeDemo(t.deps.write)).toEqual(Object.fromEntries(Object.keys(wiped).map((table) => [table, 0])))
})
