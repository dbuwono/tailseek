import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  compactNumber,
  compactUsd,
  dexName,
  holdLabel,
  holdVsOverall,
  liveHeadline,
  liveRoomLines,
  roomSharePct,
  shortMint,
  tierMix,
  tierMixLine,
} from './token-stats.ts'

test('compact numbers keep three digits and take a unit from a thousand up', () => {
  assert.equal(compactNumber(812.4), '812')
  assert.equal(compactNumber(1234), '1.23K')
  assert.equal(compactNumber(45_600), '45.6K')
  assert.equal(compactNumber(123_456_789), '123M')
  assert.equal(compactNumber(2.5e9), '2.50B')
  assert.equal(compactNumber(7e12), '7.00T')
  assert.equal(compactUsd(1_500_000), '$1.50M')
})

test('a mint is shortened, and a pool exchange id reads as a name', () => {
  assert.equal(shortMint('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'), 'JUPy…DvCN')
  assert.equal(shortMint('short'), 'short')
  assert.equal(dexName('raydium-clmm'), 'Raydium Clmm')
  assert.equal(dexName('orca'), 'Orca')
})

test('the headline needs a live event with holders, and counts in the singular', () => {
  assert.equal(liveHeadline({ liveEvents: 3, liveHolders: 24 }), '24 holders at 3 live events')
  assert.equal(liveHeadline({ liveEvents: 1, liveHolders: 1 }), '1 holder at 1 live event')
  assert.equal(liveHeadline({ liveEvents: 0, liveHolders: 0 }), null)
  assert.equal(liveHeadline(undefined), null)
})

test('the share of the room is whole, and unknown without a sound member count', () => {
  assert.equal(roomSharePct({ holders: 3, memberCount: 8 }), 38)
  assert.equal(roomSharePct({ holders: 3, memberCount: 3 }), 100)
  assert.equal(roomSharePct({ holders: 3, memberCount: 2 }), null)
  assert.equal(roomSharePct({ holders: 3 }), null)
})

test('a room hold is compared with the overall one only when both are known', () => {
  assert.equal(holdVsOverall(90, 45), '2× longer')
  assert.equal(holdVsOverall(30, 45), '1.5× shorter')
  assert.equal(holdVsOverall(46, 45), 'same hold')
  assert.equal(holdVsOverall(null, 45), null)
  assert.equal(holdVsOverall(90, null), null)
  assert.equal(holdVsOverall(0, 45), null)
  assert.equal(holdLabel(42), '42 d')
  assert.equal(holdLabel(150), '5 mo')
  assert.equal(holdLabel(365), '365+ d')
})

test('the tier mix lists only tiers with holders, strongest first; the line takes the two largest', () => {
  assert.deepEqual(tierMix({ rock: 3, diamond: 5 }), [
    { count: 5, name: 'Diamond', pct: 63, tier: 'diamond' },
    { count: 3, name: 'Rock', pct: 38, tier: 'rock' },
  ])
  assert.deepEqual(tierMix({}), [])
  assert.deepEqual(tierMix(undefined), [])
  assert.equal(tierMixLine({ rock: 6, diamond: 1, tourist: 3 }), '60% Rock · 30% Tourist')
  assert.equal(tierMixLine(undefined), null)
})

test('a live room says who holds here, then how; a missing number leaves its part out', () => {
  const room = { holders: 6, id: 'r', name: 'n', recordedAt: '' }
  assert.equal(
    liveRoomLines({ ...room, avgHoldDays: 90, memberCount: 16, roomPnlPct: 4.5, tiers: { diamond: 4 } }, 45),
    '6 holders here · 38% of the room\nAvg hold 3 mo (2× longer) · 100% Diamond · Room PnL +4.5%',
  )
  assert.equal(liveRoomLines({ ...room, avgHoldDays: null, roomPnlPct: null }, 45), '6 holders here')
  assert.equal(liveRoomLines({ ...room, holders: 1, roomPnlPct: -2 }, null), '1 holder here\nRoom PnL -2.0%')
})
