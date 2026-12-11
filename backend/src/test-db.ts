import { SQL } from 'bun'
import { afterEach, beforeEach } from 'bun:test'

import { createDb, migrate, type Db, type Sql } from './db'
import type { Tasks } from './tasks'

/** Await stopped background tasks so one test cannot write into the next test's database state. */
export const testUrl = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5432/tailseek_test'
const url = testUrl

/** The tests empty every table: a URL whose database name does not end in `_test` stops the run before any query. */
function testDatabaseName(raw: string): string {
  const name = new URL(raw).pathname.slice(1)
  if (!name.endsWith('_test')) throw new Error(`TEST_DATABASE_URL must name a database that ends in _test, not ${name}`)
  return name
}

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

/** Delete children before parents so cleanup satisfies foreign keys without resetting identity counters. */
async function cleanStatement(db: Sql): Promise<string> {
  const tables = await db<{ name: string }[]>`
    select relname as name from pg_class
    where relkind = 'r' and relnamespace = 'public'::regnamespace and relname <> 'schema_migrations'
    order by oid desc`
  return tables.map(({ name }) => `delete from "${name}";`).join('\n')
}

await ensureDatabase(url)

export const testDb: Db = createDb(url, { max: 4, connection: { synchronous_commit: 'off' } })

await testDb.db.unsafe('drop schema if exists public cascade; create schema public')
await migrate(testDb.db)
const clean = await cleanStatement(testDb.db)
const made: Tasks[] = []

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

/** Avoid Bun's rejects matcher because it can hang on rejected Bun SQL transactions. */
export const rejection = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => undefined,
    (error: unknown) => error,
  )
