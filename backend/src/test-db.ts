import { SQL } from 'bun'
import { afterEach, beforeEach } from 'bun:test'

import { createDb, migrate, type Db, type Sql } from './db'
import type { Tasks } from './tasks'

/**
 * The test preload (`bunfig.toml`). One Postgres database for the whole `bun test` run: `TEST_DATABASE_URL`, default
 * `postgres://postgres@127.0.0.1:5432/tailseek_test`. Bun runs the test files one after another in one process, so
 * one pool and one schema serve all of them. At the start the schema is dropped and migrated again from
 * `MIGRATIONS`, the same code as production. Before each test every table is emptied with one `delete from` per table
 * in one round trip (measured: under 10 ms; `truncate` 138 ms, a schema per test 176 ms, a database per test 900 ms).
 * After each test the background work of every `Tasks` the test made is stopped and awaited, so no record, metrics
 * build or demo timer of one test writes into the next. The sessions turn `synchronous_commit` off: a commit does
 * not wait for the disk.
 */
/** The URL of the test database, for a test that opens a second pool. */
export const testUrl = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5432/tailseek_test'
const url = testUrl

/** The tests empty every table: a URL whose database name does not end in `_test` stops the run before any query. */
function testDatabaseName(raw: string): string {
  const name = new URL(raw).pathname.slice(1)
  if (!name.endsWith('_test')) throw new Error(`TEST_DATABASE_URL must name a database that ends in _test, not ${name}`)
  return name
}

/** Creates the test database when it is missing, from the `postgres` database of the same server. */
async function ensureDatabase(raw: string): Promise<void> {
  const name = testDatabaseName(raw)
  const admin = new URL(raw)
  admin.pathname = '/postgres'
  const server = new SQL({ url: admin.toString(), max: 1 })
  try {
    const found = await server`select 1 from pg_database where datname = ${name}`
    if (found.length === 0) await server.unsafe(`create database "${name}"`)
  } finally {
    await server.close()
  }
}

/**
 * One `delete from` per table, the newest table first, so a child goes before its parent (each foreign key points to
 * an older table in `MIGRATIONS`). The identity counters are not reset: no test may depend on an ID value.
 */
async function cleanStatement(db: Sql): Promise<string> {
  const tables = await db<{ name: string }[]>`
    select relname as name from pg_class
    where relkind = 'r' and relnamespace = 'public'::regnamespace and relname <> 'schema_migrations'
    order by oid desc`
  return tables.map(({ name }) => `delete from "${name}";`).join('\n')
}

await ensureDatabase(url)

/** The pool and the `write` that every test uses: `makeDeps` takes them from here. */
export const testDb: Db = createDb(url, { max: 4, connection: { synchronous_commit: 'off' } })

await testDb.db.unsafe('drop schema if exists public cascade; create schema public')
await migrate(testDb.db)
const clean = await cleanStatement(testDb.db)
const made: Tasks[] = []

/** Registers a `Tasks` that the current test made; `makeDeps` calls it, and so does a test that calls `createTasks`. */
export function track(tasks: Tasks): Tasks {
  made.push(tasks)
  return tasks
}

beforeEach(async () => {
  await testDb.db.unsafe(clean)
})

afterEach(async () => {
  for (const tasks of made.splice(0)) {
    tasks.stop()
    await tasks.settle()
  }
})

/**
 * The error that `promise` rejects with, or undefined when it resolves. Tests use it in place of `expect(p).rejects`:
 * in `bun test` 1.3.3 that form never settles when `p` is a rejected Bun.sql transaction (measured: 3 of 3 runs
 * timed out), and `writes.test.ts` refuses it in every test file.
 */
export const rejection = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => undefined,
    (error: unknown) => error,
  )
