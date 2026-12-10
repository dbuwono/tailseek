import assert from 'node:assert/strict'
import test from 'node:test'

import { metLine, shortDate } from './met-line.ts'

const now = new Date(2026, 11, 20, 12)
// Local noon, so the day is the same in every time zone the test runs in.
const at = (y: number, m: number, d: number) => new Date(y, m, d, 12).toISOString()
const shake = (roomName: string, when: string) => ({ at: when, roomId: 'r', roomName, signature: null })

test('short date: day and month, the year only when it is not this year', () => {
  assert.equal(shortDate(at(2026, 11, 12), now), '12 Dec')
  assert.equal(shortDate(at(2026, 0, 3), now), '3 Jan')
  assert.equal(shortDate(at(2025, 11, 12), now), '12 Dec 2025')
  assert.equal(shortDate('garbage', now), '')
})

test('met line uses the newest handshake, which comes first', () => {
  const handshakes = [shake('Solana Jakarta', at(2026, 11, 12)), shake('Breakpoint', at(2026, 5, 1))]
  assert.equal(metLine({ handshakes, metAt: at(2026, 5, 1) }, now), 'Met at Solana Jakarta · 12 Dec')
})

test('met line without a handshake or a date still reads', () => {
  assert.equal(metLine({ handshakes: [], metAt: at(2026, 5, 1) }, now), 'Met 1 Jun')
  assert.equal(metLine({ handshakes: [shake('Breakpoint', 'garbage')], metAt: 'garbage' }, now), 'Met at Breakpoint')
  assert.equal(metLine({ handshakes: [], metAt: 'garbage' }, now), 'Met')
})
