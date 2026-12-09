import type { JoinResponse, RoomWave } from '@tailseek/sdk'
import assert from 'node:assert/strict'
import test from 'node:test'

import { deleteDone, reasonValid, withoutMember, withoutWavesWith } from './safety.ts'

test('reason: trimmed, not empty, at most 500 code points', () => {
  assert.equal(reasonValid('   '), false)
  assert.equal(reasonValid('  spam '), true)
  assert.equal(reasonValid('a'.repeat(500)), true)
  assert.equal(reasonValid('a'.repeat(501)), false)
  assert.equal(reasonValid('😀'.repeat(500)), true)
  assert.equal(reasonValid(` ${'😀'.repeat(501)} `), false)
})

test('withoutMember drops one member and keeps the object when absent', () => {
  const room = { members: [{ address: 'A' }, { address: 'B' }] } as unknown as JoinResponse
  assert.deepEqual(
    withoutMember(room, 'A').members.map((m) => m.address),
    ['B'],
  )
  assert.equal(withoutMember(room, 'Z'), room)
})

test('withoutWavesWith drops waves in both directions only', () => {
  const w = (waveId: string, from: string, to: string) => ({ from, to, waveId }) as unknown as RoomWave
  const list = [w('1', 'me', 'B'), w('2', 'B', 'me'), w('3', 'C', 'me'), w('4', 'B', 'C')]
  assert.deepEqual(
    withoutWavesWith(list, 'me', 'B').map((x) => x.waveId),
    ['3', '4'],
  )
})

test('delete is done on success and on unauthorized only', () => {
  assert.equal(deleteDone(null), true)
  assert.equal(deleteDone({ code: 'unauthorized' }), true)
  assert.equal(deleteDone({ code: 'internal' }), false)
  assert.equal(deleteDone(new Error('x')), false)
})
