import type { Card, RecapResponse, TokenMetrics } from '@tailseek/sdk'
import assert from 'node:assert/strict'
import test from 'node:test'

import { cardShareText, leaderboardShareText, recapShareText } from './share-text.ts'

const tok = (symbol: string, tier: TokenMetrics['tier'], holdDays: number | null): TokenMetrics => ({
  dipBuyer: false,
  drawdown: null,
  holdDays,
  neverSold: false,
  portfolioPct: 61.5,
  symbol,
  tier,
  token: 'So11111111111111111111111111111111111111112',
  vsEntry: null,
})
const card = (holdings: TokenMetrics[]): Card => ({
  badges: [],
  holdings,
  metricsStatus: 'ready',
  narrativeDna: [],
  quotes: [],
})
const FOOTER = 'Tailseek: spot your people at any event'

test('card text: strongest tier headline, tokens, footer', () => {
  const text = cardShareText(card([tok('BONK', 'paper', 3), tok('SOL', 'diamond', 412), tok('JUP', 'rock', null)]))
  assert.equal(text, `Diamond hands confirmed.\nSOL DIAMOND · 412d held\nJUP ROCK\nBONK PAPER · 3d held\n${FOOTER}`)
})

test('card text: headline per tier and at most 3 tokens', () => {
  assert.ok(cardShareText(card([tok('A', 'rock', 1), tok('B', 'paper', 1)])).startsWith('Solid as a rock.'))
  assert.ok(cardShareText(card([tok('A', 'paper', 1)])).startsWith('Paper hands detected.'))
  assert.ok(cardShareText(card([tok('A', 'tourist', 1)])).startsWith('Just visiting.'))
  const many = cardShareText(card(['A', 'B', 'C', 'D'].map((s) => tok(s, 'rock', 1))))
  assert.equal(many.split('\n').length, 5)
})

test('card text never leaks an address or an amount', () => {
  const text = cardShareText(card([tok('SOL', 'diamond', 10)]))
  assert.ok(!text.includes('So1111'))
  assert.ok(!text.includes('61.5'))
  assert.ok(!text.includes('$'))
})

const leaders = [
  { address: 'AAAA1111', demo: false, handshakes: 5, skrName: 'ann.skr' },
  { address: 'BBBB2222', demo: false, handshakes: 1 },
  { address: 'CCCC3333', demo: false, handshakes: 0 },
]

test('leaderboard text: rank, singular, and a fallback', () => {
  assert.equal(leaderboardShareText('Cafe', leaders, 'BBBB2222'), `2. in Cafe with 1 handshake.\n${FOOTER}`)
  assert.equal(leaderboardShareText('Cafe', leaders, 'AAAA1111').split('\n')[0], '1. in Cafe with 5 handshakes.')
  for (const me of ['CCCC3333', 'ZZZZ']) {
    assert.equal(leaderboardShareText('Cafe', leaders, me), `Shaking hands in Cafe.\n${FOOTER}`)
  }
})

test('leaderboard text names no one else', () => {
  const text = leaderboardShareText('Cafe', leaders, 'BBBB2222')
  assert.ok(!text.includes('ann.skr') && !text.includes('AAAA') && !text.includes('BBBB'))
})

const MINT = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const recap = (over: Partial<RecapResponse> = {}): RecapResponse => ({
  handshakes: 9,
  peakMembers: 24,
  pulsePct: 1.25,
  room: {
    closedAt: null,
    createdAt: '2026-12-10T10:00:00.000Z',
    description: null,
    id: 'room-1',
    isPublic: true,
    name: 'Solana Jakarta',
  },
  roomPnlPct: 12.5,
  topHandshaker: { address: 'AAAA1111', demo: false, handshakes: 5, skrName: 'ann.skr' },
  topTokens: [
    {
      avgHoldDays: 40,
      holders: 7,
      quote: { change24hPct: 3.2, imageUrl: null, priceUsd: 0.87, symbol: 'JUP', token: MINT },
      symbol: 'JUP',
      token: MINT,
    },
  ],
  you: { handshakes: 1, met: [{ address: 'BBBB2222', skrName: 'bob.skr', verified: true, demo: false }] },
  ...over,
})

test('recap text: counts, top token and the attribution', () => {
  assert.equal(
    recapShareText(recap()),
    'Solana Jakarta on Tailseek: 24 people, 9 handshakes. Top token: JUP. Data by CoinGecko.',
  )
  assert.equal(
    recapShareText(recap({ handshakes: 1, peakMembers: 1 })).split('.')[0],
    'Solana Jakarta on Tailseek: 1 person, 1 handshake',
  )
})

test('recap text: no people count without a snapshot, no token part without a top token', () => {
  assert.equal(
    recapShareText(recap({ handshakes: 0, peakMembers: 0, topTokens: [] })),
    'Solana Jakarta on Tailseek: 0 handshakes.',
  )
})

test('recap text never leaks a person, an address, an amount or the room id', () => {
  const text = recapShareText(recap())
  for (const secret of ['ann.skr', 'bob.skr', 'AAAA', 'BBBB', MINT, 'room-1', '$', '0.87', '12.5', '1.25', 'http']) {
    assert.ok(!text.includes(secret), secret)
  }
})
