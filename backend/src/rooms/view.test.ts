import { PRESET_TOGGLES } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import type { Member } from './registry'
import { holding, member } from './test-members'
import { computeAggregates, pnlChanges, visibleMember } from './view'

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

const metrics = (tokens: string[], valueUsd = 1000, unrealizedPnlUsd = 100) => ({
  holdings: tokens.map((token) => holding(token)),
  dna: tokens.map((token) => ({ token, categories: [token === 'wif' ? 'Gaming' : 'Meme'], weight: 25 })),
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
  expect(aggregates.sharedBag).toEqual([
    { token: 'bonk', symbol: 'BONK', holders: 3, avgHoldDays: 15, tiers: { rock: 3 }, dipBuyers: 3 },
  ])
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

test('the Shared Bag counts only what cards show; the room PnL still counts a Ghost', () => {
  const trio = (prefix: string, patch: Partial<Member>) => ['1', '2', '3'].map((n) => member(prefix + n, patch))
  const shown = trio('s', { metrics: metrics(['bonk', USDC]) })
  const ghosts = trio('g', { preset: 'ghost', toggles: PRESET_TOGGLES.open, metrics: metrics(['ghost'], 400, -100) })
  const hiders = trio('h', { hiddenTokens: ['hidden'], metrics: metrics(['hidden']) })
  const quiet = trio('q', { toggles: { ...PRESET_TOGGLES.social, token: false }, metrics: metrics(['quiet']) })
  const aggregates = computeAggregates([...shown, ...ghosts, ...hiders, ...quiet])
  expect(aggregates).toMatchObject({ memberCount: 12, ghostCount: 3, roomPnlPct: 6.3 })
  expect(aggregates.sharedBag.map((token) => [token.token, token.holders])).toEqual([['bonk', 3]])
  expect(visibleMember(shown[0]!, ghosts[0]!)).toBeNull()
  expect(visibleMember(shown[0]!, hiders[0]!)?.holdings).toEqual([])
})

test('the Shared Bag averages hold days only of the members who show them', () => {
  const holder = (id: string, days: number, patch = {}) =>
    member(id, { ...patch, metrics: { ...metrics(['bonk']), holdings: [holding('bonk', days)] } })
  const quiet = holder('q', 300, { toggles: { ...PRESET_TOGGLES.social, holdDays: false } })
  expect(computeAggregates([holder('a', 10), holder('b', 20), quiet]).sharedBag).toEqual([
    { token: 'bonk', symbol: 'BONK', holders: 3, avgHoldDays: 15, tiers: { rock: 3 }, dipBuyers: 3 },
  ])
})

test('the Shared Bag counts tiers and dip buyers only of the members who show them, and never a Ghost', () => {
  const holder = (id: string, patch = {}, tier: 'diamond' | 'rock' = 'rock') =>
    member(id, { ...patch, metrics: { ...metrics(['bonk']), holdings: [{ ...holding('bonk', 10), tier }] } })
  const noTier = holder('q', { toggles: { ...PRESET_TOGGLES.social, tier: false, dipBuyer: false } }, 'diamond')
  const ghost = holder('g', { preset: 'ghost' }, 'diamond')
  const [bonk] = computeAggregates([holder('a', {}, 'diamond'), holder('b'), noTier, ghost]).sharedBag
  expect(bonk).toMatchObject({ holders: 3, tiers: { diamond: 1, rock: 1 }, dipBuyers: 2 })
  const hidden = { toggles: { ...PRESET_TOGGLES.social, tier: false, dipBuyer: false } }
  const [quiet] = computeAggregates([holder('a', hidden), holder('b', hidden), holder('c', hidden)]).sharedBag
  expect(quiet).toEqual({ token: 'bonk', symbol: 'BONK', holders: 3, avgHoldDays: 10 })
})

test('pnlChanges counts the members added, removed and changed', () => {
  const before = new Map([
    ['a', '1:0'],
    ['b', '1:0'],
    ['c', '1:0'],
  ])
  expect(pnlChanges(before, new Map(before))).toBe(0)
  expect(
    pnlChanges(
      before,
      new Map([
        ['b', '1:0'],
        ['c', '2:0'],
        ['d', '1:0'],
      ]),
    ),
  ).toBe(3)
  expect(pnlChanges(before, new Map(), 2)).toBe(2)
  expect(pnlChanges(before, new Map([['a', '2:0']]), 1)).toBe(1)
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
    { category: 'Gaming', pct: 50 },
    { category: 'Meme', pct: 50 },
  ])
  const hider = member('h', { hiddenTokens: ['bonk'], metrics: metrics(['bonk', 'wif']) })
  expect(visibleMember(viewer, hider)?.narrativeDna).toEqual([{ category: 'Gaming', pct: 100 }])
})

test('visibility: a blocked pair sees nothing of each other, in both directions, and nobody sees themselves', () => {
  const a = member('a', { blocks: new Set(['addr-b']) })
  const b = member('b')
  expect(visibleMember(a, b)).toBeNull()
  expect(visibleMember(b, a)).toBeNull()
  expect(visibleMember(a, a)).toBeNull()
})

test('a stablecoin is never shown, even when hiddenTokens is empty', () => {
  const target = member('t', { hiddenTokens: [], metrics: metrics([USDC, 'bonk']) })
  const shown = visibleMember(member('v'), target)
  expect(shown?.holdings.map((h) => h.token)).toEqual(['bonk'])
})
