import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

/** Check write handles in tests so a new database statement cannot bypass transaction serialization. */
const ALLOWED = new Set([
  'auth/sessions.ts: delete from sessions',
  'auth/sessions.ts: insert into sessions',
  'auth/siws.ts: delete from nonces',
  'auth/siws.ts: insert into nonces',
  'metrics/cache.ts: delete from token_cache',
  'metrics/cache.ts: insert into token_cache',
  'rooms/live.ts: insert into room_snapshots',
])

const WRITE = /\b(\w+)(?:<[^`>]*>)?`\s*(insert into \w+|update \w+|delete from \w+)/g

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') && !entry.name.startsWith('test-')
        ? [join(dir, entry.name)]
        : [],
  )
}

test('every write runs on tx inside write(), except the allow-listed single statements', () => {
  const root = import.meta.dir
  const found = sources(root).flatMap((path) =>
    [...readFileSync(path, 'utf8').matchAll(WRITE)]
      .filter(([, tag]) => tag !== 'tx')
      .map(([, , statement]) => `${relative(root, path).replaceAll('\\', '/')}: ${statement}`),
  )
  expect(found.filter((write) => !ALLOWED.has(write))).toEqual([])
})

test('the check finds a write on the pool', () => {
  const sample = 'await db`insert into blocks (a) values (1)`; await tx`update rooms set x = 1`'
  expect([...sample.matchAll(WRITE)].map(([, tag, statement]) => `${tag}: ${statement}`)).toEqual([
    'db: insert into blocks',
    'tx: update rooms',
  ])
})

test('no test file uses expect(...).rejects: it never settles on a rejected Bun.sql transaction; use rejection()', () => {
  const root = import.meta.dir
  const tests = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? tests(join(dir, entry.name))
        : entry.name.endsWith('.test.ts')
          ? [join(dir, entry.name)]
          : [],
    )
  const found = tests(root).filter(
    (path) => !path.endsWith('writes.test.ts') && /\)\s*\.rejects\b/.test(readFileSync(path, 'utf8')),
  )
  expect(found.map((path) => relative(root, path))).toEqual([])
})
