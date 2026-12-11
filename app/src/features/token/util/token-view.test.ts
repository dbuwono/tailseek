import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  canBuy,
  eventRows,
  jupiterSwapUrl,
  seeAllEventsLabel,
  SOL_MINT,
  tokenRoomLine,
  tokenStatLine,
  tradeLabel,
} from './token-view.ts'

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

test('buy: any token but SOL and the stablecoins', () => {
  assert.equal(canBuy(BONK, 'BONK'), true)
  assert.equal(canBuy(SOL_MINT, 'SOL'), false)
  assert.equal(canBuy(USDC, 'USDC'), false)
  assert.equal(canBuy(USDC, ''), false)
  assert.equal(canBuy('SomeOtherMint', ' usdt '), false)
  assert.equal(canBuy(BONK, ''), true)
  assert.equal(canBuy(BONK, null), true)
  assert.equal(canBuy(USDC, null), false)
})

test('buy: the Jupiter link swaps from SOL to the mint', () => {
  assert.equal(jupiterSwapUrl(BONK), `https://jup.ag/swap/SOL-${BONK}`)
  assert.equal(jupiterSwapUrl(BONK, 'sell'), `https://jup.ag/swap/${BONK}-SOL`)
  assert.equal(jupiterSwapUrl('a/b?c', 'sell'), null)
  assert.equal(jupiterSwapUrl('a/b?c'), null)
  assert.equal(canBuy('a/b?c', 'X'), false)
})

test('the bar label drops a symbol that is missing or too long for half the width', () => {
  assert.equal(tradeLabel('buy', 'BONK'), 'Buy BONK')
  assert.equal(tradeLabel('sell', 'FARTCOIN'), 'Sell FARTCOIN')
  assert.equal(tradeLabel('buy', null), 'Buy')
  assert.equal(tradeLabel('sell', ' '), 'Sell')
  assert.equal(tradeLabel('buy', 'LONGSYMBOL'), 'Buy')
})

test('the stat line and the event line count in singular and plural', () => {
  assert.equal(tokenStatLine({ events: 4, holders: 16 }), 'Held at 4 events · 16 holders')
  assert.equal(tokenStatLine({ events: 1, holders: 1 }), 'Held at 1 event · 1 holder')
  assert.equal(tokenRoomLine(6, '12 Nov'), '6 holders · 12 Nov')
  assert.equal(tokenRoomLine(1, 'Today'), '1 holder · Today')
})

test('events: five while closed, then the detail and every page with no room twice', () => {
  const rooms = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ id: `r${from + i}` }))
  assert.deepEqual(eventRows(rooms(0, 8), [rooms(8, 10)], false), rooms(0, 5))
  assert.deepEqual(eventRows(rooms(0, 3), [], false), rooms(0, 3))
  assert.deepEqual(eventRows(rooms(0, 8), [], true), rooms(0, 8))
  assert.deepEqual(eventRows(rooms(0, 8), [rooms(6, 10), rooms(10, 12)], true), rooms(0, 12))
  assert.equal(seeAllEventsLabel(12), 'See all 12 events')
})
