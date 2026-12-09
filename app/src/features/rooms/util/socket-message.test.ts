import assert from 'node:assert/strict'
import test from 'node:test'

import type { JoinResponse } from '@tailseek/sdk'

import { ApiError } from '../../auth/data-access/api-fetch.ts'
import { FixTimeoutError, FixUnavailableError } from '../../discover/util/join-failure-message.ts'
import { applyRoomMessage, isFinalJoinError, parseServerMessage, removedStep } from './socket-message.ts'

const aggregates = { fearGreed: null, ghostCount: 1, memberCount: 3, pulsePct: 2, roomPnlPct: null, sharedBag: [] }
const member = { address: 'a', holdings: [], preset: 'social', verified: false }
const frame = (value: unknown) => JSON.stringify(value)

test('parses each message the room reads', () => {
  const messages = [
    { aggregates, members: [member], t: 'room' },
    { pct: 4, roomId: 'r', t: 'pulse', ts: 1 },
    { from: 'b', t: 'wave', waveId: 'w' },
    { contact: { address: 'b', meetPoint: null, skrName: null }, t: 'wave_accepted', waveId: 'w' },
    { handshakeId: 'h', status: 'complete', t: 'handshake' },
    { progress: 1, questId: 'five-hands', roomId: 'r', t: 'quest' },
    { reason: 'timeout', roomId: 'r', t: 'removed' },
  ]
  for (const m of messages) assert.deepEqual(parseServerMessage(frame(m)), m, m.t)
})

test('drops junk, unknown types, pins and messages missing a field the room reads', () => {
  for (const raw of [
    'not json',
    frame(null),
    frame([]),
    frame('room'),
    frame({ t: 'nope' }),
    frame({ address: 'a', dxM: 1, dyM: 2, t: 'pin' }),
    frame({ aggregates, t: 'room' }),
    frame({ aggregates: { ...aggregates, ghostCount: '1' }, members: [], t: 'room' }),
    frame({ aggregates, members: [{ preset: 'open' }], t: 'room' }),
    frame({ roomId: 'r', t: 'pulse' }),
    frame({ t: 'wave', waveId: 'w' }),
    frame({ contact: null, t: 'wave_accepted', waveId: 'w' }),
    frame({ handshakeId: 'h', status: 'done', t: 'handshake' }),
    frame({ questId: 'q', roomId: 'r', t: 'quest' }),
    frame({ reason: 'kicked', roomId: 'r', t: 'removed' }),
  ])
    assert.equal(parseServerMessage(raw), null, raw)
})

test('a room message replaces members and aggregates; a pulse only the pulse', () => {
  const prev = { aggregates: { ...aggregates, pulsePct: null }, members: [], room: {} } as unknown as JoinResponse
  const room = applyRoomMessage(prev, { aggregates, members: [member] as JoinResponse['members'], t: 'room' })
  assert.equal(room?.members.length, 1)
  assert.equal(room?.aggregates, aggregates)
  assert.equal(applyRoomMessage(prev, { pct: 7, roomId: 'r', t: 'pulse', ts: 1 })?.aggregates.pulsePct, 7)
  assert.equal(applyRoomMessage(undefined, { pct: 7, roomId: 'r', t: 'pulse', ts: 1 }), undefined)
})

test('removed: restored ends, a timeout inside rejoins, closed is closed, the rest is outside', () => {
  assert.equal(removedStep({ inside: true, reason: 'timeout', restored: true }), 'restored')
  assert.equal(removedStep({ inside: true, reason: 'timeout', restored: false }), 'rejoin')
  assert.equal(removedStep({ inside: false, reason: 'timeout', restored: false }), 'outside')
  assert.equal(removedStep({ inside: true, reason: 'outside', restored: false }), 'outside')
  assert.equal(removedStep({ inside: true, reason: 'closed', restored: false }), 'closed')
})

test('only a rejoin failure that retrying cannot fix is final', () => {
  assert.equal(isFinalJoinError(new FixUnavailableError()), true)
  for (const code of ['outside_radius', 'room_closed', 'mocked_location', 'coarse_location', 'not_found', 'forbidden'])
    assert.equal(isFinalJoinError(new ApiError(code as 'forbidden', 'x')), true, code)
  assert.equal(isFinalJoinError(new FixTimeoutError()), false)
  assert.equal(isFinalJoinError(new ApiError('network', 'x')), false)
  assert.equal(isFinalJoinError(new ApiError('internal', 'x')), false)
})
