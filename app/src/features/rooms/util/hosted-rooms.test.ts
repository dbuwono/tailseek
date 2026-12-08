import assert from 'node:assert/strict'
import test from 'node:test'

import { type HostedRoom, pruneHosted, upsertHosted } from './hosted-rooms.ts'

const room = (roomId: string, closesAt: number): HostedRoom => ({
  closesAt,
  isPublic: false,
  name: roomId,
  roomId,
  url: `https://x/r/${roomId}`,
})

test('prune drops rooms that closed, and keeps the rest in order', () => {
  const list = [room('a', 100), room('b', 50), room('c', 200)]
  assert.deepEqual(
    pruneHosted(list, 100).map((r) => r.roomId),
    ['c'],
  )
  assert.deepEqual(
    pruneHosted(list, 10).map((r) => r.roomId),
    ['a', 'b', 'c'],
  )
})

test('upsert adds a new room and replaces one with the same id', () => {
  const list = [room('a', 1), room('b', 2)]
  assert.deepEqual(
    upsertHosted(list, room('c', 3)).map((r) => r.roomId),
    ['a', 'b', 'c'],
  )
  const next = upsertHosted(list, { ...room('a', 9), name: 'new' })
  assert.equal(next.length, 2)
  assert.equal(next.find((r) => r.roomId === 'a')?.name, 'new')
  assert.equal(list[0].closesAt, 1)
})
