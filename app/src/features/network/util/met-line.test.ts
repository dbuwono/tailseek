import assert from 'node:assert/strict'
import test from 'node:test'

import { metLine, metShort, networkSections, shortDate } from './met-line.ts'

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

test('short met line: the room and the date, the date alone, or "Met"', () => {
  assert.equal(
    metShort({ handshakes: [shake('Solana Jakarta', at(2026, 11, 12))], metAt: at(2026, 10, 1) }, now),
    'Solana Jakarta · 12 Dec',
  )
  assert.equal(metShort({ handshakes: [], metAt: at(2026, 10, 1) }, now), '1 Nov')
  assert.equal(metShort({ handshakes: [], metAt: 'nope' }, now), 'Met')
})

test('network sections: this week, this month, last month, earlier, in that order', () => {
  const person = (id: string, when: string) => ({ handshakes: [], id, metAt: when })
  const people = [
    person('old', at(2026, 8, 14)),
    person('week', at(2026, 11, 18)),
    person('month', at(2026, 11, 2)),
    person('last', at(2026, 10, 22)),
    person('week2', at(2026, 11, 15)),
    person('bad', 'nope'),
  ]
  assert.deepEqual(
    networkSections(people, now).map((s) => [s.title, s.data.map((p) => p.id)]),
    [
      ['This week', ['week', 'week2']],
      ['December', ['month']],
      ['November', ['last']],
      ['Earlier', ['old', 'bad']],
    ],
  )
  assert.deepEqual(networkSections([], now), [])
})

test('network sections: the newest handshake decides, and January looks back to December', () => {
  const jan = new Date(2027, 0, 20, 12)
  const sections = networkSections(
    [
      { handshakes: [shake('A', at(2026, 11, 28))], metAt: at(2026, 5, 1) },
      { handshakes: [], metAt: at(2026, 10, 30) },
    ],
    jan,
  )
  assert.deepEqual(
    sections.map((s) => s.title),
    ['December', 'Earlier'],
  )
})

test('network sections: a time ahead of the clock is this week or this month, never before them', () => {
  const sections = networkSections(
    [
      { handshakes: [], id: 'now', metAt: at(2026, 11, 19) },
      { handshakes: [], id: 'next-month', metAt: at(2027, 0, 3) },
    ],
    now,
  )
  assert.deepEqual(
    sections.map((s) => [s.title, s.data.map((p) => p.id)]),
    [['This week', ['now', 'next-month']]],
  )
})

test('a demo room loses its "DEMO ·" prefix in the met lines, so the date is not cut off', () => {
  const person = {
    handshakes: [{ at: '2026-12-01T10:00:00Z', roomId: 'r', roomName: 'DEMO · Solana Builders' }],
    metAt: '',
  }
  const now = new Date('2026-12-11T00:00:00Z')
  assert.equal(metShort(person as never, now), 'Solana Builders · 1 Dec')
  assert.equal(metLine(person as never, now), 'Met at Solana Builders · 1 Dec')
})
