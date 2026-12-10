import type { RoomWave } from '@tailseek/sdk'
import assert from 'node:assert/strict'
import test from 'node:test'

import {
  applyAccepted,
  applyWave,
  incomingWaves,
  memberWaveState,
  metAddresses,
  metContacts,
  removeWave,
  takeNewlyAccepted,
  upsertWave,
  waveErrorMessage,
} from './waves.ts'

const contact = { address: 'B', demo: false, meetPoint: 'Gate 3', skrName: 'bob.skr' }
const NONE = new Map<string, number>()
const pending = (waveId: string, from: string, to: string): RoomWave => ({
  contact: null,
  from,
  status: 'pending',
  to,
  waveId,
})

test('a wave message adds an incoming pending wave once', () => {
  const once = applyWave([], { from: 'B', waveId: 'w1' }, 'A')
  assert.deepEqual(once, [pending('w1', 'B', 'A')])
  assert.equal(applyWave(once, { from: 'B', waveId: 'w1' }, 'A'), once)
})

test('wave_accepted marks a known wave and adds an unknown one', () => {
  const known = applyAccepted([pending('w1', 'A', 'B')], { contact, waveId: 'w1' }, 'A')
  assert.equal(known[0].status, 'accepted')
  assert.equal(known[0].from, 'A')
  const added = applyAccepted([], { contact, waveId: 'w2' }, 'A')
  assert.deepEqual(added[0], { contact, from: 'B', status: 'accepted', to: 'A', waveId: 'w2' })
})

test('upsert keeps the direction of a known wave and removeWave drops it', () => {
  const list = upsertWave([pending('w1', 'B', 'A')], { contact, from: 'A', status: 'accepted', to: 'B', waveId: 'w1' })
  assert.equal(list.length, 1)
  assert.equal(list[0].from, 'B')
  assert.equal(list[0].status, 'accepted')
  assert.deepEqual(removeWave(list, 'w1'), [])
})

test('a wave accepted before the request answers stays accepted', () => {
  const early = applyAccepted([], { contact, waveId: 'w1' }, 'A')
  const list = upsertWave(early, { contact: null, from: 'A', status: 'pending', to: 'B', waveId: 'w1' })
  assert.equal(list[0].status, 'accepted')
  assert.deepEqual(list[0].contact, contact)
  assert.equal(memberWaveState(list, 'A', 'B', NONE, 0).kind, 'accepted')
})

test('member state: none, waiting, incoming, accepted', () => {
  assert.deepEqual(memberWaveState([], 'A', 'B', NONE, 0), { kind: 'none' })
  assert.deepEqual(memberWaveState([pending('w', 'A', 'B')], 'A', 'B', NONE, 0), { kind: 'waiting' })
  assert.deepEqual(memberWaveState([pending('w', 'B', 'A')], 'A', 'B', NONE, 0), { kind: 'incoming' })
  const accepted: RoomWave = { ...pending('w', 'B', 'A'), contact, status: 'accepted' }
  assert.deepEqual(memberWaveState([accepted], 'A', 'B', NONE, 0), {
    contact,
    kind: 'accepted',
    sealed: false,
    waveId: 'w',
  })
  assert.deepEqual(memberWaveState([{ ...accepted, sealed: true }], 'A', 'B', NONE, 0), {
    contact,
    kind: 'accepted',
    sealed: true,
    waveId: 'w',
  })
  assert.deepEqual(memberWaveState([pending('w', 'C', 'A')], 'A', 'B', NONE, 0), { kind: 'none' })
})

test('a pending wave in either direction stops counting after ten minutes', () => {
  const seen = new Map([['w', 0]])
  assert.deepEqual(memberWaveState([pending('w', 'A', 'B')], 'A', 'B', seen, 9 * 60_000), { kind: 'waiting' })
  assert.deepEqual(memberWaveState([pending('w', 'A', 'B')], 'A', 'B', seen, 11 * 60_000), { kind: 'none' })
  assert.deepEqual(memberWaveState([pending('w', 'B', 'A')], 'A', 'B', seen, 11 * 60_000), { kind: 'none' })
})

test('incoming waves hide after ten minutes from first sight', () => {
  const waves = [pending('w1', 'B', 'A'), pending('w2', 'C', 'A'), pending('w3', 'A', 'D')]
  const seen = new Map([
    ['w1', 0],
    ['w2', 5 * 60_000],
  ])
  assert.deepEqual(
    incomingWaves(waves, 'A', seen, 11 * 60_000).map((w) => w.waveId),
    ['w2'],
  )
})

test('an accepted wave is announced once', () => {
  const seen = new Set<string>()
  const accepted: RoomWave = { ...pending('w1', 'B', 'A'), contact, status: 'accepted' }
  assert.equal(takeNewlyAccepted([accepted], seen).length, 1)
  assert.equal(takeNewlyAccepted([accepted], seen).length, 0)
  assert.equal(takeNewlyAccepted([pending('w2', 'B', 'A')], seen).length, 0)
})

test('met means a sealed handshake: an accepted wave alone is not met', () => {
  const accepted: RoomWave = { ...pending('w1', 'B', 'A'), contact, status: 'accepted' }
  const other = { ...contact, address: 'C' }
  const sealed: RoomWave = { ...pending('w3', 'A', 'C'), contact: other, sealed: true, status: 'accepted' }
  assert.deepEqual(metContacts([accepted, pending('w2', 'B', 'A')]), [])
  assert.deepEqual(metContacts([accepted, sealed]), [other])
  assert.deepEqual([...metAddresses([accepted, sealed, pending('w2', 'D', 'A')], 'A')], ['C'])
})

test('wave error messages', () => {
  assert.equal(waveErrorMessage('too_many_waves'), '5 waves open. Wait for a reply.')
  assert.equal(waveErrorMessage('forbidden'), 'Switch to Social to wave.')
  assert.equal(waveErrorMessage('not_found'), 'Member not visible.')
  assert.equal(waveErrorMessage(undefined), 'Could not wave. Try again.')
})
