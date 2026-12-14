import assert from 'node:assert/strict'
import test from 'node:test'

import type { FeedItem } from '@tailseek/sdk'

import { eventLine, feedItems, feedPostLabel, feedSay, feedSentence, heldLine, timeAgo } from './feed-line.ts'

const base = {
  actor: { address: 'a', skrName: null, verified: false, demo: false },
  at: '2026-12-10T00:00:00.000Z',
  id: 'x',
}
const holding = (holdDays: number, symbol = 'JUP'): FeedItem => ({
  ...base,
  holdDays,
  kind: 'holding',
  quote: null,
  symbol,
  token: 'mint',
})
const event = (met: number): FeedItem => ({ ...base, kind: 'event', met, roomId: 'r', roomName: 'Solana Meetup' })

test('holding sentence: the symbol, and no hold time (the row shows when)', () => {
  assert.equal(feedSentence(holding(3)), 'started holding JUP')
  assert.equal(feedSentence(holding(2, '')), 'started holding a token')
})

test('event sentence leaves out a zero met count', () => {
  assert.equal(feedSentence(event(4)), 'was at Solana Meetup · met 4')
  assert.equal(feedSentence(event(0)), 'was at Solana Meetup')
})

test('badge sentence uses the badge name of the card', () => {
  assert.equal(feedSentence({ ...base, badge: 'diamond-hands', kind: 'badge' }), 'earned Diamond hands')
})

test('post line: short, the card below carries the object', () => {
  assert.equal(feedSay(holding(3)), 'Started holding JUP')
  assert.equal(feedSay(holding(3, '')), 'Started holding a token')
  assert.equal(feedSay(event(4)), 'Was at this room')
  assert.equal(feedSay({ ...base, badge: 'diamond-hands', kind: 'badge' }), 'Earned a badge')
})

test('held line: whole days, and under a day', () => {
  assert.equal(heldLine(0.4), 'Held under a day')
  assert.equal(heldLine(1), 'Held 1d')
  assert.equal(heldLine(13.9), 'Held 13d')
})

test('event line: met count and when, each left out when empty', () => {
  assert.equal(eventLine(4, '3h'), 'met 4 · 3h ago')
  assert.equal(eventLine(0, '2d'), '2d ago')
  assert.equal(eventLine(2, 'now'), 'met 2 · just now')
  assert.equal(eventLine(1, '12 Dec'), 'met 1 · 12 Dec')
  assert.equal(eventLine(0, ''), '')
})

test('post label: who, what, when, and the price of a token', () => {
  const now = new Date('2026-12-10T03:00:00.000Z')
  assert.equal(feedPostLabel(event(4), now), 'a was at Solana Meetup · met 4. 3h')
  const priya = { address: 'So1anaAddre55So1anaAddre55', demo: false, skrName: 'priya.skr', verified: true }
  assert.equal(
    feedPostLabel(
      {
        ...base,
        actor: priya,
        holdDays: 3,
        kind: 'holding',
        quote: { change24hPct: 3.2, imageUrl: null, priceUsd: 0.84, symbol: 'JUP', token: 'mint' },
        symbol: 'JUP',
        token: 'mint',
      },
      now,
    ),
    'priya.skr, verified Seeker, started holding JUP. 3h. $0.840 · +3.2%',
  )
  assert.equal(
    feedPostLabel(
      {
        ...base,
        actor: { ...priya, demo: true, skrName: null, verified: false },
        badge: 'diamond-hands',
        kind: 'badge',
      },
      now,
    ),
    'So1a…re55 (demo) earned Diamond hands. 3h',
  )
  assert.equal(feedPostLabel({ ...event(0), at: 'garbage' }, now), 'a was at Solana Meetup')
})

test('time ago: now, minutes, hours, days, then the short date', () => {
  const now = new Date(2026, 11, 20, 12)
  const ago = (ms: number) => timeAgo(new Date(now.getTime() - ms).toISOString(), now)
  assert.equal(ago(59_000), 'now')
  assert.equal(ago(-5_000), 'now')
  assert.equal(ago(5 * 60_000), '5m')
  assert.equal(ago(3 * 3_600_000 + 59 * 60_000), '3h')
  assert.equal(ago(2 * 86_400_000), '2d')
  assert.equal(ago(6 * 86_400_000), '6d')
  assert.equal(ago(8 * 86_400_000), '12 Dec')
  assert.equal(timeAgo('garbage', now), '')
})

test('pages become one list without a repeated id', () => {
  const a = { ...holding(1), id: 'a' }
  const b = { ...event(1), id: 'b' }
  assert.deepEqual(feedItems([{ items: [a, b] }, { items: [b] }]), [a, b])
  assert.deepEqual(feedItems(undefined), [])
})
