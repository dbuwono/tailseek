import { expect, test } from 'bun:test'

import { testDb } from '../test-db'
import { createCache } from './cache'

const TTL = 60_000

test('many: a failed load keeps the cached hits and rejects only the misses', async () => {
  const cache = createCache(testDb.db, () => Date.now())
  const loaded = await cache.many(['a', 'b'], TTL, async (keys) => new Map(keys.map((key) => [key, { v: key }])))
  expect(loaded).toEqual([
    { status: 'fulfilled', value: { v: 'a' } },
    { status: 'fulfilled', value: { v: 'b' } },
  ])

  const down = new Error('coingecko down')
  const asked: string[][] = []
  const results = await cache.many<{ v: string }>(['a', 'c', 'b', 'd'], TTL, async (keys) => {
    asked.push(keys)
    throw down
  })
  expect(asked).toEqual([['c', 'd']])
  expect(results).toEqual([
    { status: 'fulfilled', value: { v: 'a' } },
    { status: 'rejected', reason: down },
    { status: 'fulfilled', value: { v: 'b' } },
    { status: 'rejected', reason: down },
  ])

  // the failure was not cached: the next call loads the misses again
  const again = await cache.many(['c'], TTL, async () => new Map([['c', { v: 'c' }]]))
  expect(again).toEqual([{ status: 'fulfilled', value: { v: 'c' } }])
})
