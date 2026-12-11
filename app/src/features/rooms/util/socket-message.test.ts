import assert from 'node:assert/strict'
import test from 'node:test'

import type { JoinResponse } from '@tailseek/sdk'

import { ApiError } from '../../auth/data-access/api-fetch.ts'
import { FixTimeoutError, FixUnavailableError } from '../../discover/util/join-failure-message.ts'
import { applyRoomMessage, closeStep, isFinalJoinError, parseServerMessage, removedStep } from './socket-message.ts'

const token = { avgHoldDays: null, holders: 3, symbol: 'BONK', token: 'b' }
const aggregates = { fearGreed: null, ghostCount: 1, memberCount: 3, pulsePct: 2, roomPnlPct: null, sharedBag: [token] }
const holding = { symbol: 'BONK', tier: 'diamond', vsEntry: null }
const member = { address: 'a', holdings: [holding], preset: 'social', verified: false }
const WS_CLOSE = { rateLimited: 4008, replaced: 4002, sessionExpired: 4001 }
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
    { message: { at: 'a', clientId: 'c', from: 'b', id: 1, text: 'gm' }, peer: 'b', t: 'dm' },
    { peer: 'b', t: 'dm_read', upTo: 4 },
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
    frame({ aggregates: { ...aggregates, sharedBag: [{ ...token, avgHoldDays: '4' }] }, members: [], t: 'room' }),
    frame({ aggregates: { ...aggregates, sharedBag: [null] }, members: [], t: 'room' }),
    frame({ aggregates, members: [{ ...member, holdings: [{ tier: 'gold' }] }], t: 'room' }),
    frame({ aggregates, members: [{ ...member, holdings: [{ vsEntry: '2' }] }], t: 'room' }),
    frame({ aggregates, members: [{ ...member, narrativeDna: [{ category: 'meme' }] }], t: 'room' }),
    frame({ roomId: 'r', t: 'pulse' }),
    frame({ t: 'wave', waveId: 'w' }),
    frame({ contact: null, t: 'wave_accepted', waveId: 'w' }),
    frame({ handshakeId: 'h', status: 'done', t: 'handshake' }),
    frame({ questId: 'q', roomId: 'r', t: 'quest' }),
    frame({ reason: 'kicked', roomId: 'r', t: 'removed' }),
    frame({ peer: 'b', t: 'dm' }),
    frame({ peer: 'b', t: 'dm_read' }),
    frame({ t: 'dm_read', upTo: 4 }),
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

test('close: session expired signs out, replaced waits for RETRY, rate limited backs off longest, else retry', () => {
  assert.equal(closeStep(4001, WS_CLOSE), 'sign_out')
  assert.equal(closeStep(4002, WS_CLOSE), 'replaced')
  assert.equal(closeStep(4008, WS_CLOSE), 'rate_limited')
  assert.equal(closeStep(1006, WS_CLOSE), 'retry')
  assert.equal(closeStep(undefined, WS_CLOSE), 'retry')
})
