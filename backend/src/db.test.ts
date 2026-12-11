import { expect, test } from 'bun:test'

import { createDb, databaseState, migrate, MIGRATIONS, sqlState, stillHeld, type Tx } from './db'
import { iso } from './http'
import { rejection, testDb, testUrl } from './test-db'

const { db, write } = testDb
const at = iso(Date.parse('2026-12-10T00:00:00Z'))
const until = iso(Date.parse('2026-12-10T12:00:00Z'))
const needsTx = (tx: Tx) => tx

// @ts-expect-error a pool handle is not a Tx: only write() makes one
needsTx(db)

const room = (id: string, radius = 50) =>
  db`insert into rooms (id, host_profile_id, name, lat, lng, radius_m, is_public, created_at, closes_at)
     values (${id}, 'h', 'r', 1, 2, ${radius}, true, ${at}, ${until})`

const failure = async (run: () => Promise<unknown>) => {
  try {
    await run()
  } catch (error) {
    return sqlState(error)
  }
  return 'no error'
}

test('migrate makes the 18 tables and one row per migration; a second and two concurrent migrates change nothing', async () => {
  const [{ n }] = await db`select count(*)::int as n from pg_tables
    where schemaname = 'public' and tablename <> 'schema_migrations'`
  expect(n).toBe(18)
  const [a, b] = [createDb(testUrl, { max: 1 }), createDb(testUrl, { max: 1 })]
  await Promise.all([migrate(a.db), migrate(b.db), migrate(db)])
  expect([...(await db`select version from schema_migrations order by version`)]).toEqual(
    MIGRATIONS.map((_, i) => ({ version: i + 1 })),
  )
  await Promise.all([a.close(), b.close()])
})

test('a migration edited after a database applied it stops the boot', async () => {
  const [{ sha256 }] = await db`select sha256 from schema_migrations where version = 1`
  await db`update schema_migrations set sha256 = 'edited' where version = 1`
  try {
    expect(await rejection(migrate(db))).toHaveProperty('message', 'migration 1 was edited after a database applied it')
  } finally {
    await db`update schema_migrations set sha256 = ${sha256} where version = 1`
  }
})

test('a room radius outside 50 to 500 m is refused by the database', async () => {
  expect(await failure(() => room('r49', 49))).toBe('23514')
  expect(await failure(() => room('r501', 501))).toBe('23514')
  expect(await failure(() => room('r50', 50))).toBe('no error')
})

test('a closed room keeps no center, and a JSON column refuses a JSON string', async () => {
  await room('r1')
  expect(await failure(() => db`update rooms set closed_at = ${at} where id = 'r1'`)).toBe('23514')
  await db`insert into profiles (id, address, created_at) values ('p', 'a', ${at})`
  expect(await failure(() => db`update profiles set toggles = ${JSON.stringify({ pin: true })} where id = 'p'`)).toBe(
    '23514',
  )
  await db`update profiles set toggles = ${{ pin: true, card: false }} where id = 'p'`
  const [row] = await db`select toggles from profiles where id = 'p'`
  expect(JSON.stringify(row.toggles)).toBe('{"pin":true,"card":false}')
})

test('a missing parent is SQLSTATE 23503, which the app answers as a gone account', async () => {
  expect(
    await failure(() => db`insert into sessions (token_hash, profile_id, expires_at) values ('t', 'nobody', ${at})`),
  ).toBe('23503')
})

test('text compares in code-unit order, as JavaScript does', async () => {
  const [{ less }] = await db`select ${'B'}::text collate "C" < ${'a'}::text collate "C" as less`
  expect(less).toBe('B' < 'a')
  await db`insert into profiles (id, address, created_at) values ('b', 'B', ${at}), ('a', 'a', ${at})`
  const rows = await db<{ address: string }[]>`select address from profiles order by address`
  expect(rows.map((row) => row.address)).toEqual(['B', 'a'])
})

test('snapshot_rank counts members twice, plus one for a Shared Bag or a room PnL', async () => {
  const rank = async (data: object) => (await db`select snapshot_rank(${data}::json) as r`)[0].r
  expect(await rank({ memberCount: 3, sharedBag: [], roomPnlPct: null })).toBe(6)
  expect(await rank({ memberCount: 3, sharedBag: [{ token: 't' }], roomPnlPct: null })).toBe(7)
  expect(await rank({ memberCount: 3, sharedBag: [], roomPnlPct: 1.5 })).toBe(7)
})

test('20 concurrent creates under write() keep a cap of 3 rows', async () => {
  const create = (i: number) =>
    write(async (tx) => {
      const [{ open }] = await tx<
        { open: number }[]
      >`select count(*)::int as open from rooms where host_profile_id = 'h'`
      if (open! >= 3) return 'refused'
      await tx`insert into rooms (id, host_profile_id, name, lat, lng, radius_m, is_public, created_at, closes_at)
               values (${`r${i}`}, 'h', 'r', 1, 2, 50, true, ${at}, ${until})`
      return 'created'
    })
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => create(i)))
  expect(results.filter((result) => result === 'created')).toHaveLength(3)
  expect((await db`select count(*)::int as n from rooms`)[0].n).toBe(3)
})

test('a write inside a write fails at once, and the lock is free after it', async () => {
  expect(String(await rejection(write(async () => write(async () => 1))))).toContain('write() inside write()')
  expect(await write(async (tx) => (await tx`select 1 as one`)[0].one)).toBe(1)
})

test('a write that throws rolls back and frees the lock', async () => {
  const error = await rejection(
    write(async (tx) => {
      await tx`insert into profiles (id, address, created_at) values ('x', 'x', ${at})`
      throw new Error('boom')
    }),
  )
  expect(error).toHaveProperty('message', 'boom')
  expect((await db`select count(*)::int as n from profiles where id = 'x'`)[0].n).toBe(0)
  expect(await write(async () => 'free')).toBe('free')
})

test('a write past its time limit rolls back, runs no in-memory step, and the next write runs', async () => {
  const short = createDb(testUrl, { max: 2, writeTimeoutMs: 100 })
  const steps: string[] = []
  const late = rejection(
    short.write(async (tx) => {
      await tx`insert into profiles (id, address, created_at) values ('slow', 'slow', ${at})`
      await Bun.sleep(250)
      stillHeld(tx)
      steps.push('registry step')
    }),
  )
  const next = short.write(async (tx) => (await tx`select count(*)::int as n from profiles where id = 'slow'`)[0].n)
  expect(String(await late)).toContain('more than 100 ms')
  expect(await next).toBe(0)
  await Bun.sleep(250)
  expect(steps).toEqual([])
  await short.close()
})

test('a statement that runs past statement_timeout fails inside the write, which frees the lock', async () => {
  const [{ statement_timeout, lock_timeout }] = await db`
    select current_setting('statement_timeout') as statement_timeout, current_setting('lock_timeout') as lock_timeout`
  expect([statement_timeout, lock_timeout]).toEqual(['4s', '4s'])
  const short = createDb(testUrl, { max: 2, connection: { statement_timeout: '100ms' } })
  const error = await rejection(short.write(async (tx) => tx`select pg_sleep(1)`))
  expect(sqlState(error)).toBe('57014')
  expect(await short.write(async () => 'free')).toBe('free')
  await short.close()
})

test('two processes (two pools, two queues) still write one at a time through the advisory lock', async () => {
  const other = createDb(testUrl, { max: 2 })
  const order: string[] = []
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let entered = () => {}
  const inside = new Promise<void>((resolve) => (entered = resolve))
  const first = write(async (tx) => {
    await tx`select 1`
    order.push('first in')
    entered()
    await held
    order.push('first out')
  })
  await inside
  const second = other.write(async () => {
    order.push('second in')
  })
  await Bun.sleep(150)
  release()
  await Promise.all([first, second])
  expect(order).toEqual(['first in', 'first out', 'second in'])
  await other.close()
})

test('a write has a connection of its own, so a busy read pool cannot hold it up', async () => {
  const full = createDb(testUrl, { max: 1 })
  let release = () => {}
  let held = () => {}
  const holding = new Promise<void>((resolve) => (held = resolve))
  const busy = full.db.begin(async () => {
    held()
    await new Promise<void>((resolve) => (release = resolve))
  })
  await holding
  expect(await full.write(async (tx) => (await tx`select 1 as one`)[0].one)).toBe(1)
  release()
  await busy
  await full.close()
})

/** Holds a transaction open on its own pool until `release()`, after `run` ran in it. */
function holdOpen(run: (tx: Tx) => Promise<unknown>) {
  const pool = createDb(testUrl, { max: 1 })
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  let ready = () => {}
  const started = new Promise<void>((resolve) => (ready = resolve))
  const done = pool.db.begin(async (tx) => {
    await run(tx as Tx)
    ready()
    await gate
  })
  return { started, release: async () => (release(), await done, await pool.close()) }
}

test('databaseState: up, down for a closed pool, stuck for a pool with no free connection, and that query is cancelled', async () => {
  expect(await databaseState(db, 1_000)).toBe('up')
  const closed = createDb(testUrl, { max: 1 })
  await closed.close()
  const started = performance.now()
  expect(await databaseState(closed.db, 1_000)).toBe('down')
  expect(performance.now() - started).toBeLessThan(500)

  const busy = createDb(testUrl, { max: 1 })
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const holding = busy.db.begin(() => gate)
  expect(await databaseState(busy.db, 100)).toBe('stuck')
  release()
  await holding
  expect(await databaseState(busy.db, 1_000)).toBe('up')
  await busy.close()
})

test('a write that waits past 3 times its limit is stuck until it settles', async () => {
  const other = holdOpen((tx) => tx`select pg_advisory_xact_lock(7301)`)
  await other.started
  const slow = createDb(testUrl, { max: 2, writeTimeoutMs: 50 })
  expect(slow.write.stuck!()).toBe(false)
  const waiting = slow.write((tx) => tx`select 1`)
  await Bun.sleep(100)
  expect(slow.write.stuck!()).toBe(false)
  await Bun.sleep(100)
  expect(slow.write.stuck!()).toBe(true)
  await other.release()
  await waiting
  expect(slow.write.stuck!()).toBe(false)
  await slow.close()
})
