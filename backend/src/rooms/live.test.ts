import type { Aggregates, WsServerMessage } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import type { ProfileRow } from '../auth/profiles'
import { openDb } from '../db'
import type { WalletMetrics } from '../metrics/engine'
import type { Hub } from '../ws/hub'
import { createLive } from './live'
import { holding } from './test-members'

const PLACE = { center: { lat: -6.2, lng: 106.8166 }, radiusM: 50 }
const BONK: WalletMetrics = { holdings: [holding('bonk')], dna: [], valueUsd: 0, unrealizedPnlUsd: 0 }
const FLUSHED_MS = 150

/** Metrics with no token and a PnL value: `valueUsd` and the unrealized PnL in USD. */
const priced = (valueUsd: number, unrealizedPnlUsd: number): WalletMetrics => ({
  holdings: [],
  dna: [],
  valueUsd,
  unrealizedPnlUsd,
})

/**
 * Live rooms on a hub that only records what it sends, and one helper that joins a new Social profile to room `r`.
 */
function setup() {
  const db = openDb(':memory:')
  const sent: { profileId: string; message: WsServerMessage }[] = []
  const send = (profileId: string, message: WsServerMessage) => void sent.push({ profileId, message })
  const live = createLive({ db, hub: { websocket: {}, listen: () => {}, send } as unknown as Hub, now: () => 0 })
  const join = (id: string) => {
    db.run("insert or ignore into profiles (id, address, preset, created_at) values (?, ?, 'social', 'now')", [
      id,
      `addr-${id}`,
    ])
    live.join('r', PLACE, db.query('select * from profiles where id = ?').get(id) as ProfileRow, null)
  }
  const updates = (profileId: string): Aggregates[] =>
    sent.flatMap(({ profileId: to, message }) => (to === profileId && message.t === 'room' ? [message.aggregates] : []))
  return { live, join, updates }
}

test('the tick sends the waiting update with the old numbers first, then the new numbers alone', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3']) t.join(id)
  for (const id of ['p1', 'p2', 'p3']) t.live.setMetrics(id, BONK)
  t.live.sweep()
  await Bun.sleep(FLUSHED_MS)
  expect(t.updates('p1').map(({ memberCount, sharedBag }) => [memberCount, sharedBag.length])).toEqual([
    [3, 0],
    [3, 1],
  ])
})

test('a room of fewer than 3 members shows no tick numbers, to members and to spectators', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3']) t.join(id)
  for (const id of ['p1', 'p2', 'p3']) t.live.setMetrics(id, BONK)
  t.live.sweep()
  expect(t.live.aggregates('r').sharedBag).toHaveLength(1)
  t.live.leave('r', 'p3')
  await Bun.sleep(FLUSHED_MS)
  expect(t.updates('p1').at(-1)).toMatchObject({ memberCount: 2, sharedBag: [] })
  expect(t.live.aggregates('r').sharedBag).toEqual([])
})

test('the same metrics again send no room update', async () => {
  const t = setup()
  for (const id of ['p1', 'p2']) t.join(id)
  t.live.setMetrics('p1', BONK)
  await Bun.sleep(FLUSHED_MS)
  const before = t.updates('p2').length
  t.live.setMetrics('p1', structuredClone(BONK))
  await Bun.sleep(FLUSHED_MS)
  expect(t.updates('p2')).toHaveLength(before)
})

test('the room PnL takes a new value only when at least 3 members changed their part since the last value shown', () => {
  const t = setup()
  const pnl = () => t.live.aggregates('r').roomPnlPct
  for (const id of ['p1', 'p2', 'p3']) {
    t.join(id)
    t.live.setMetrics(id, priced(1000, 100))
  }
  t.live.sweep()
  expect(pnl()).toBe(11.1)
  t.join('p4')
  t.live.setMetrics('p4', priced(500, 400))
  t.live.sweep()
  expect(pnl()).toBe(11.1)
  t.join('p5')
  t.live.setMetrics('p5', priced(1000, 100))
  t.live.sweep()
  expect(pnl()).toBe(11.1)
  t.live.setMetrics('p1', priced(1000, 200))
  t.live.sweep()
  expect(pnl()).toBe(25)
})

test('a room that emptied starts the room PnL gate again', () => {
  const t = setup()
  const fill = () => {
    for (const id of ['p1', 'p2', 'p3']) {
      t.join(id)
      t.live.setMetrics(id, priced(1000, 100))
    }
    t.live.sweep()
  }
  fill()
  expect(t.live.aggregates('r').roomPnlPct).toBe(11.1)
  for (const id of ['p1', 'p2', 'p3']) t.live.leave('r', id)
  t.live.sweep()
  fill()
  expect(t.live.aggregates('r').roomPnlPct).toBe(11.1)
})

test('the room PnL is null at once below 3 members with a PnL value, and stays null until 3 changed', () => {
  const t = setup()
  const pnl = () => t.live.aggregates('r').roomPnlPct
  for (const id of ['p1', 'p2', 'p3']) {
    t.join(id)
    t.live.setMetrics(id, priced(1000, 100))
  }
  t.live.sweep()
  expect(pnl()).toBe(11.1)
  t.live.setMetrics('p3', priced(0, 0))
  t.live.sweep()
  expect(pnl()).toBeNull()
  t.live.setMetrics('p3', priced(1000, 300))
  t.live.sweep()
  expect(pnl()).toBeNull()
})
