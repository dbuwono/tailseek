import type { Aggregates, WsServerMessage } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import type { ProfileRow } from '../auth/profiles'
import type { WalletMetrics } from '../metrics/engine'
import type { Hub } from '../ws/hub'
import { createPulse, type StreamEvents } from '../pulse/pulse'
import { createTasks } from '../tasks'
import { testDb, track } from '../test-db'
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

type Handlers = Parameters<Hub['listen']>[0]

/**
 * Live rooms on a hub that only records what it sends, with helpers that join a Social profile to a room (`r` by
 * default), store the Ghost preset for a profile, and send a heartbeat for room `r`. The pulse runs on a fake price
 * stream: `price` gives it one price, `carried` is the last token list it gave the stream. `sweep`, `refresh` and
 * `close` run in a write, as the server runs them.
 */
function setup() {
  const { db, write } = testDb
  const sent: { profileId: string; message: WsServerMessage }[] = []
  const send = (profileId: string, message: WsServerMessage) => void sent.push({ profileId, message })
  let handlers: Handlers | undefined
  const listen = (next: Handlers) => void (handlers = next)
  const clock = { now: 0 }
  let events: StreamEvents | undefined
  let carried: string[] = []
  const pulse = createPulse({
    openStream: (next) => {
      events = next
      return { carry: (tokens) => void (carried = tokens) }
    },
    poll: async () => new Map(),
    now: () => clock.now,
    every: () => {},
  })
  const hub = { websocket: {}, listen, send } as unknown as Hub
  const live = createLive({ db, hub, now: () => clock.now, pulse, tasks: track(createTasks()) })
  const join = async (id: string, roomId = 'r') => {
    await db`insert into profiles (id, address, preset, created_at) values (${id}, ${`addr-${id}`}, 'social', 'now')
             on conflict do nothing`
    const [row] = await db<ProfileRow[]>`select * from profiles where id = ${id}`
    return write((tx) => live.join(tx, roomId, PLACE, row!, null))
  }
  const ghost = async (id: string) => {
    await db`update profiles set preset = 'ghost' where id = ${id}`
  }
  const sweep = () => live.sweep(write)
  const refresh = (id: string) => write((tx) => live.refresh(tx, id))
  const close = (id: string) => write((tx) => live.close(tx, id))
  const heartbeat = (id: string, inside: boolean) => handlers?.message(id, { t: 'hb', roomId: 'r', inside })
  const updates = (profileId: string): Aggregates[] =>
    sent.flatMap(({ profileId: to, message }) => (to === profileId && message.t === 'room' ? [message.aggregates] : []))
  const pulses = (profileId: string) =>
    sent.flatMap(({ profileId: to, message }) => (to === profileId && message.t === 'pulse' ? [message.pct] : []))
  const price = (token: string, usd: number) => events!.price(token, usd)
  return { live, join, ghost, sweep, refresh, close, heartbeat, updates, clock, pulses, price, carried: () => carried }
}

test('the tick sends the waiting update with the old numbers first, then the new numbers alone', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3']) await t.join(id)
  for (const id of ['p1', 'p2', 'p3']) t.live.setMetrics(id, BONK)
  await t.sweep()
  await Bun.sleep(FLUSHED_MS)
  expect(t.updates('p1').map(({ memberCount, sharedBag }) => [memberCount, sharedBag.length])).toEqual([
    [3, 0],
    [3, 1],
  ])
})

test('a room of fewer than 3 members shows no tick numbers, to members and to spectators', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3']) await t.join(id)
  for (const id of ['p1', 'p2', 'p3']) t.live.setMetrics(id, BONK)
  await t.sweep()
  expect(t.live.aggregates('r').sharedBag).toHaveLength(1)
  t.live.leave('r', 'p3')
  await Bun.sleep(FLUSHED_MS)
  expect(t.updates('p1').at(-1)).toMatchObject({ memberCount: 2, sharedBag: [] })
  expect(t.live.aggregates('r').sharedBag).toEqual([])
})

test('the same metrics again send no room update', async () => {
  const t = setup()
  for (const id of ['p1', 'p2']) await t.join(id)
  t.live.setMetrics('p1', BONK)
  await Bun.sleep(FLUSHED_MS)
  const before = t.updates('p2').length
  t.live.setMetrics('p1', structuredClone(BONK))
  await Bun.sleep(FLUSHED_MS)
  expect(t.updates('p2')).toHaveLength(before)
})

test('the room PnL takes a new value only when at least 3 members changed their part', async () => {
  const t = setup()
  const pnl = () => t.live.aggregates('r').roomPnlPct
  for (const id of ['p1', 'p2', 'p3']) {
    await t.join(id)
    t.live.setMetrics(id, priced(1000, 100))
  }
  await t.sweep()
  expect(pnl()).toBe(11.1)
  await t.join('p4')
  t.live.setMetrics('p4', priced(500, 400))
  await t.sweep()
  expect(pnl()).toBe(11.1)
  await t.join('p5')
  t.live.setMetrics('p5', priced(1000, 100))
  await t.sweep()
  expect(pnl()).toBe(11.1)
  t.live.setMetrics('p1', priced(2000, 100))
  await t.sweep()
  expect(pnl()).toBe(17)
  t.live.setMetrics('p2', priced(1000, 200))
  await t.sweep()
  expect(pnl()).toBe(17)
})

/** Joins each profile with metrics of `valueUsd` 1000 and an unrealized PnL of 100 times its number, then ticks. */
async function fill(t: ReturnType<typeof setup>, numbers: number[]) {
  for (const n of numbers) {
    await t.join(`p${n}`)
    t.live.setMetrics(`p${n}`, priced(1000, 100 * n))
  }
  await t.sweep()
}

test('the room PnL gate remembers the values shown after the room emptied', async () => {
  const t = setup()
  await fill(t, [1, 2, 3, 4])
  expect(t.live.aggregates('r').roomPnlPct).toBe(33.3)
  for (const n of [1, 2, 3, 4]) t.live.leave('r', `p${n}`)
  await t.sweep()
  await fill(t, [1, 2, 3])
  expect(t.live.aggregates('r').roomPnlPct).toBeNull()
})

test('members who leave and come back with the same parts do not open the room PnL gate', async () => {
  const t = setup()
  const pnl = () => t.live.aggregates('r').roomPnlPct
  await fill(t, [1, 2, 3, 4, 5, 6])
  expect(pnl()).toBe(53.8)
  for (const n of [1, 2, 3]) t.live.leave('r', `p${n}`)
  await t.sweep()
  expect(pnl()).toBe(100)
  t.live.setMetrics('p6', priced(1000, 50))
  await t.sweep()
  expect(pnl()).toBe(100)
  await fill(t, [1, 2, 3])
  expect(pnl()).toBe(100)
})

test('a recount passes the room PnL gate too', async () => {
  const t = setup()
  const pnl = () => t.live.aggregates('r').roomPnlPct
  await fill(t, [1, 2, 3, 4, 5, 6])
  expect(pnl()).toBe(53.8)
  t.live.leave('r', 'p6')
  await Bun.sleep(FLUSHED_MS)
  expect(pnl()).toBe(53.8)
  for (const id of ['p5', 'p4']) t.live.leave('r', id)
  await Bun.sleep(FLUSHED_MS)
  expect(pnl()).toBe(25)
})

test('a privacy change recounts the Shared Bag at the next update, and a joiner never sees a card that is gone', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3', 'p4']) {
    await t.join(id)
    t.live.setMetrics(id, BONK)
  }
  await t.sweep()
  expect(t.live.aggregates('r').sharedBag[0]?.holders).toBe(4)
  await t.ghost('p4')
  await t.refresh('p4')
  expect((await t.join('p5')).aggregates.sharedBag).toEqual([])
  await Bun.sleep(FLUSHED_MS)
  expect(t.updates('p1').at(-1)).toMatchObject({ ghostCount: 1, sharedBag: [{ token: 'bonk', holders: 3 }] })
})

test('a sweep right after a privacy change sends a joiner only the new numbers', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3', 'p4']) {
    await t.join(id)
    t.live.setMetrics(id, BONK)
  }
  await t.sweep()
  await t.ghost('p4')
  await t.refresh('p4')
  await t.join('p5')
  await t.sweep()
  await Bun.sleep(FLUSHED_MS)
  expect(t.updates('p5').map(({ sharedBag }) => sharedBag[0]?.holders)).toEqual([3])
})

test('a re-join of the same room as a Ghost recounts the Shared Bag', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3', 'p4']) {
    await t.join(id)
    t.live.setMetrics(id, BONK)
  }
  await t.sweep()
  await t.ghost('p4')
  await t.join('p4')
  expect((await t.join('p5')).aggregates.sharedBag).toEqual([])
  await Bun.sleep(FLUSHED_MS)
  expect(t.updates('p1').at(-1)).toMatchObject({ ghostCount: 1, sharedBag: [{ token: 'bonk', holders: 3 }] })
})

test('a member who leaves, walks out or moves to another room no longer counts in the Shared Bag', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']) {
    await t.join(id)
    t.live.setMetrics(id, BONK)
  }
  await t.sweep()
  const holders = async () => {
    await Bun.sleep(FLUSHED_MS)
    return t.live.aggregates('r').sharedBag[0]?.holders
  }
  expect(await holders()).toBe(6)
  t.live.leave('r', 'p6')
  expect(await holders()).toBe(5)
  t.heartbeat('p5', false)
  expect(await holders()).toBe(4)
  await t.join('p4', 'r2')
  expect(await holders()).toBe(3)
})

test('the room PnL is null at once below 3 members with a PnL value, and stays null until 3 changed', async () => {
  const t = setup()
  const pnl = () => t.live.aggregates('r').roomPnlPct
  for (const id of ['p1', 'p2', 'p3']) {
    await t.join(id)
    t.live.setMetrics(id, priced(1000, 100))
  }
  await t.sweep()
  expect(pnl()).toBe(11.1)
  t.live.setMetrics('p3', priced(0, 0))
  await t.sweep()
  expect(pnl()).toBeNull()
  t.live.setMetrics('p3', priced(1000, 300))
  await t.sweep()
  expect(pnl()).toBeNull()
  for (const id of ['p1', 'p2']) t.live.setMetrics(id, priced(1000, 200))
  await t.sweep()
  expect(pnl()).toBe(30.4)
})

test('the members of a room get the pulse of its Shared Bag, and no one else does', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3']) await t.join(id)
  await t.join('p4', 'other')
  for (const id of ['p1', 'p2', 'p3']) t.live.setMetrics(id, BONK)
  await t.sweep()
  expect(t.carried()).toEqual(['bonk'])
  t.price('bonk', 1)
  t.clock.now = 5_000
  t.price('bonk', 1.2)
  expect(t.pulses('p1')).toEqual([0, 20])
  expect(t.pulses('p4')).toEqual([])
  expect(t.live.aggregates('r').pulsePct).toBe(20)
})

test('a room that drops below 3 members or closes stops its pulse and frees its tokens', async () => {
  const t = setup()
  const fillBonk = async () => {
    for (const id of ['p1', 'p2', 'p3']) await t.join(id)
    for (const id of ['p1', 'p2', 'p3']) t.live.setMetrics(id, BONK)
    await t.sweep()
  }
  await fillBonk()
  t.price('bonk', 1)
  t.live.leave('r', 'p3')
  await Bun.sleep(FLUSHED_MS)
  expect(t.carried()).toEqual([])
  expect(t.live.aggregates('r').pulsePct).toBe(null)
  await fillBonk()
  expect(t.carried()).toEqual(['bonk'])
  expect(t.live.aggregates('r').pulsePct).toBe(null)
  await t.close('r')
  expect(t.carried()).toEqual([])
})

test('no pulse goes out while a recount waits, and the recounted bag does not move the pulse', async () => {
  const t = setup()
  for (const id of ['p1', 'p2', 'p3', 'p4']) {
    await t.join(id)
    t.live.setMetrics(id, BONK)
  }
  await t.sweep()
  t.price('bonk', 1)
  await t.ghost('p4')
  await t.refresh('p4')
  t.clock.now = 5_000
  t.price('bonk', 1.2)
  expect(t.pulses('p1')).toEqual([0])
  await Bun.sleep(FLUSHED_MS)
  expect(t.live.aggregates('r').pulsePct).toBe(20)
  t.clock.now = 10_000
  t.price('bonk', 1.32)
  expect(t.pulses('p1')).toEqual([0, 32])
})
