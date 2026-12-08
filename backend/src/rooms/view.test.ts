import { PRESET_TOGGLES } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { holding, member } from './test-members'
import { computeAggregates, visibleMember } from './view'

const metrics = (tokens: string[], valueUsd = 1000, unrealizedPnlUsd = 100) => ({
  holdings: tokens.map((token) => holding(token)),
  dna: tokens.map((token) => ({ token, categories: [token === 'wif' ? 'Dog' : 'Meme'], weight: 25 })),
  valueUsd,
  unrealizedPnlUsd,
})

test('a token with 2 holders is not in sharedBag; a room of 2 has roomPnlPct null', () => {
  const two = [member('a', { metrics: metrics(['bonk', 'wif']) }), member('b', { metrics: metrics(['bonk']) })]
  expect(computeAggregates(two)).toEqual({
    memberCount: 2,
    ghostCount: 0,
    sharedBag: [],
    roomPnlPct: null,
    fearGreed: null,
    pulsePct: null,
  })
})

test('3 holders put a token in sharedBag with the average hold days, and room PnL appears', () => {
  const three = [
    member('a', { metrics: { ...metrics(['bonk']), holdings: [holding('bonk', 10)] } }),
    member('b', { metrics: { ...metrics(['bonk']), holdings: [holding('bonk', 20)] } }),
    member('c', { metrics: { ...metrics(['bonk', 'wif']), holdings: [holding('bonk', null), holding('wif')] } }),
  ]
  const aggregates = computeAggregates(three)
  expect(aggregates.sharedBag).toEqual([{ token: 'bonk', symbol: 'BONK', holders: 3, avgHoldDays: 15 }])
  expect(aggregates.roomPnlPct).toBe(11.1)
})

test('room PnL needs 3 members with a PnL row, not only 3 members', () => {
  const room = [member('a', { metrics: metrics(['x']) }), member('b', { metrics: metrics(['x']) }), member('c')]
  expect(computeAggregates(room).roomPnlPct).toBeNull()
  const empty = member('e', { metrics: metrics([], 0, 0) })
  expect(computeAggregates([...room.slice(0, 2), empty]).roomPnlPct).toBeNull()
  expect(computeAggregates([...room.slice(0, 2), member('d', { metrics: metrics(['x'], 400, -100) })]).roomPnlPct).toBe(
    4.3,
  )
})

test('a ghost and a hidden token count in aggregates but are never shown', () => {
  const ghost = member('g', { preset: 'ghost', toggles: PRESET_TOGGLES.ghost, metrics: metrics(['bonk']) })
  const hider = member('h', { hiddenTokens: ['bonk'], metrics: metrics(['bonk', 'wif']) })
  const third = member('t', { metrics: metrics(['bonk']) })
  const aggregates = computeAggregates([ghost, hider, third])
  expect(aggregates.memberCount).toBe(3)
  expect(aggregates.ghostCount).toBe(1)
  expect(aggregates.sharedBag.map((token) => [token.token, token.holders])).toEqual([['bonk', 3]])
  expect(visibleMember(third, ghost)).toBeNull()
  expect(visibleMember(third, hider)?.holdings.map((h) => h.token)).toEqual(['wif'])
})

test('visibility: an unverified viewer of an Open member sees Social fields only', () => {
  const open = member('o', {
    preset: 'open',
    toggles: PRESET_TOGGLES.open,
    meetPoint: 'by the coffee bar',
    pinAt: 5,
    metrics: metrics(['bonk']),
  })
  const shown = visibleMember(member('viewer'), open)
  expect(shown).toMatchObject({ address: 'addr-o', preset: 'open', verified: false })
  expect(shown).not.toHaveProperty('skrName')
  expect(shown).not.toHaveProperty('meetPoint')
  expect(shown).not.toHaveProperty('pinOn')
  expect(visibleMember(member('v', { verified: true }), open)).toMatchObject({
    skrName: 'o.skr',
    meetPoint: 'by the coffee bar',
    pinOn: true,
  })
})

test('visibility: a Social member never shows the Open fields, even with the switches on', () => {
  const social = member('s', { toggles: PRESET_TOGGLES.open, meetPoint: 'stage', pinAt: 5 })
  const shown = visibleMember(member('v', { verified: true }), social)
  expect(shown).not.toHaveProperty('skrName')
  expect(shown).not.toHaveProperty('meetPoint')
  expect(shown).not.toHaveProperty('pinOn')
})

test('visibility: a switched-off metric is absent, and the token switch hides every holding', () => {
  const quiet = member('q', {
    toggles: { ...PRESET_TOGGLES.social, vsEntry: false, narrativeDna: false },
    metrics: metrics(['bonk']),
  })
  const shown = visibleMember(member('v'), quiet)!
  expect(shown.holdings[0]).toMatchObject({ token: 'bonk', symbol: 'BONK', holdDays: 100, tier: 'rock' })
  expect(shown.holdings[0]).not.toHaveProperty('vsEntry')
  expect(shown).not.toHaveProperty('narrativeDna')
  const hidden = member('h', { toggles: { ...PRESET_TOGGLES.social, token: false }, metrics: metrics(['bonk']) })
  expect(visibleMember(member('v'), hidden)!.holdings).toEqual([])
})

test('narrative DNA comes only from the holdings that are not hidden', () => {
  const viewer = member('v')
  expect(visibleMember(viewer, member('a', { metrics: metrics(['bonk', 'wif']) }))?.narrativeDna).toEqual([
    { category: 'Dog', pct: 50 },
    { category: 'Meme', pct: 50 },
  ])
  const hider = member('h', { hiddenTokens: ['bonk'], metrics: metrics(['bonk', 'wif']) })
  expect(visibleMember(viewer, hider)?.narrativeDna).toEqual([{ category: 'Dog', pct: 100 }])
})

test('visibility: a blocked pair sees nothing of each other, in both directions, and nobody sees themselves', () => {
  const a = member('a', { blocks: new Set(['addr-b']) })
  const b = member('b')
  expect(visibleMember(a, b)).toBeNull()
  expect(visibleMember(b, a)).toBeNull()
  expect(visibleMember(a, a)).toBeNull()
})

test('a stablecoin is never shown, even when hiddenTokens is empty', () => {
  const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
  const target = member('t', { hiddenTokens: [], metrics: metrics([usdc, 'bonk']) })
  const shown = visibleMember(member('v'), target)
  expect(shown?.holdings.map((h) => h.token)).toEqual(['bonk'])
})
