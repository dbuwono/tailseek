import assert from 'node:assert/strict'
import test from 'node:test'

import { holdingFacts, pnlLabel, pnlPct } from './holding-facts.ts'
import { quoteTone } from './quote.ts'

const close = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${a} is not ${b}`)

test('PnL: the gain since entry, with its sign', () => {
  close(pnlPct(1.5), 50)
  close(pnlPct(0.7), -30)
  close(pnlPct(1), 0)
  close(pnlPct(0), -100)
})

test('PnL: none for an airdrop and none for a hidden field', () => {
  assert.equal(pnlPct(null), null)
  assert.equal(pnlPct(undefined), null)
})

test('PnL label: signed, one decimal, and flat when it rounds to zero', () => {
  assert.equal(pnlLabel(pnlPct(1.5)!), 'PnL +50.0%')
  assert.equal(pnlLabel(pnlPct(0.7)!), 'PnL -30.0%')
  assert.equal(pnlLabel(pnlPct(0)!), 'PnL -100.0%')
  assert.equal(pnlLabel(pnlPct(1.0004)!), 'PnL 0.0%')
  assert.equal(pnlLabel(pnlPct(0.9996)!), 'PnL 0.0%')
  assert.equal(quoteTone(pnlPct(1.0004)), 'plain')
  assert.equal(quoteTone(pnlPct(1.5)), 'green')
  assert.equal(quoteTone(pnlPct(0.7)), 'coral')
})

test('facts: every number the card shows, in order', () => {
  assert.deepEqual(
    holdingFacts({ dipBuyer: true, drawdown: 0.6, holdDays: 187.4, neverSold: true, portfolioPct: 41.2, vsEntry: 1.2 }),
    ['Held 187 days', '41% of bag', '60% drawdown', 'Dip buyer', 'Never sold'],
  )
})

test('facts: one day is singular, zero days is plural', () => {
  assert.deepEqual(holdingFacts({ holdDays: 1.2 }), ['Held 1 day'])
  assert.deepEqual(holdingFacts({ holdDays: 0 }), ['Held 0 days'])
  assert.deepEqual(holdingFacts({ drawdown: 0, portfolioPct: 0 }), ['0% of bag', '0% drawdown'])
})

test('facts: airdrop only for a null entry; null and hidden fields say nothing', () => {
  assert.deepEqual(holdingFacts({ vsEntry: null }), ['Airdrop'])
  assert.deepEqual(holdingFacts({ vsEntry: 0 }), [])
  assert.deepEqual(holdingFacts({}), [])
  assert.deepEqual(holdingFacts({ dipBuyer: false, drawdown: null, holdDays: null, neverSold: false }), [])
})
