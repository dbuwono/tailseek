import assert from 'node:assert/strict'
import test from 'node:test'

import type { FeedItem } from '@tailseek/sdk'

import { feedItems, feedSentence, timeAgo } from './feed-line.ts'

const base = { actor: { address: 'a', skrName: null, verified: false }, at: '2026-12-10T00:00:00.000Z', id: 'x' }
const holding = (holdDays: number, symbol = 'JUP'): FeedItem => ({
  ...base,
  holdDays,
  kind: 'holding',
  quote: null,
  symbol,
  token: 'mint',
})
const event = (met: number): FeedItem => ({ ...base, kind: 'event', met, roomId: 'r', roomName: 'Solana Jakarta' })

test('holding sentence: the symbol and the days, today on day zero', () => {
  assert.equal(feedSentence(holding(3)), 'started holding JUP · 3d')
  assert.equal(feedSentence(holding(0)), 'started holding JUP · today')
  assert.equal(feedSentence(holding(2, '')), 'started holding a token · 2d')
})

test('event sentence leaves out a zero met count', () => {
  assert.equal(feedSentence(event(4)), 'was at Solana Jakarta · met 4')
  assert.equal(feedSentence(event(0)), 'was at Solana Jakarta')
})

test('badge sentence uses the badge name of the card', () => {
  assert.equal(feedSentence({ ...base, badge: 'diamond-hands', kind: 'badge' }), 'earned Diamond hands')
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
