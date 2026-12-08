import { expect, test } from 'bun:test'

import { createRegistry } from './registry'
import { member } from './test-members'

const center = { lat: 0, lng: 0 }
const T0 = 1_000_000

test('a second join of the same profile keeps one member', () => {
  const registry = createRegistry()
  registry.join('r1', center, 50, member('a', { lastSeen: T0 }))
  registry.join('r1', center, 50, member('a', { lastSeen: T0 + 5 }))
  expect(registry.members('r1').map((m) => m.profileId)).toEqual(['a'])
})

test('a join to another room moves the member and names the room it left', () => {
  const registry = createRegistry()
  registry.join('r1', center, 50, member('a'))
  expect(registry.join('r2', center, 50, member('a'))).toBe('r1')
  expect(registry.members('r1')).toEqual([])
  expect(registry.roomOf('a')).toBe('r2')
})

test('no heartbeat for 300_001 ms removes the member with reason timeout', () => {
  const registry = createRegistry()
  registry.join('r1', center, 50, member('a', { lastSeen: T0 }))
  registry.join('r1', center, 50, member('b', { lastSeen: T0 + 1 }))
  expect(registry.sweep(T0 + 300_000)).toEqual([])
  expect(registry.sweep(T0 + 300_001)).toEqual([{ roomId: 'r1', profileId: 'a', reason: 'timeout' }])
  expect(registry.members('r1').map((m) => m.profileId)).toEqual(['b'])
})

test('a heartbeat keeps the member; inside false removes it with reason outside', () => {
  const registry = createRegistry()
  registry.join('r1', center, 50, member('a', { lastSeen: T0 }))
  expect(registry.heartbeat('r1', 'a', true, T0 + 290_000)).toBeNull()
  expect(registry.sweep(T0 + 300_001)).toEqual([])
  expect(registry.heartbeat('r1', 'a', false, T0 + 300_002)).toEqual({
    roomId: 'r1',
    profileId: 'a',
    reason: 'outside',
  })
  expect(registry.roomOf('a')).toBeUndefined()
})

test('a heartbeat from a profile that is not a member gets reason timeout', () => {
  const registry = createRegistry()
  expect(registry.heartbeat('r1', 'ghost-of-restart', true, T0)).toEqual({
    roomId: 'r1',
    profileId: 'ghost-of-restart',
    reason: 'timeout',
  })
})

test('closing a room removes and returns every member', () => {
  const registry = createRegistry()
  registry.join('r1', center, 50, member('a'))
  registry.join('r1', center, 50, member('b'))
  expect(registry.close('r1').map((m) => m.profileId)).toEqual(['a', 'b'])
  expect(registry.roomOf('a')).toBeUndefined()
  expect(registry.count('r1')).toBe(0)
})
