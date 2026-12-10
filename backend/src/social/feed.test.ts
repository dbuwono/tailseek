import { getAddressDecoder } from '@solana/kit'
import type { FeedResponse, TokenMetrics } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { createCoinGecko } from '../metrics/coingecko'
import { STABLE_MINTS } from '../metrics/holdings'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-09T10:00:00Z')
const DAY = 86_400_000
const at = (minutes: number) => new Date(START + minutes * 60_000).toISOString()
const USDC = [...STABLE_MINTS][0]!
const wallet = () => getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))

const holding = (token: string, patch: Partial<TokenMetrics> = {}): TokenMetrics => ({
  token,
  symbol: token.toUpperCase(),
  portfolioPct: 40,
  holdDays: 9,
  drawdown: 20,
  vsEntry: 1.5,
  dipBuyer: false,
  neverSold: true,
  tier: 'paper',
  ...patch,
})

function setup(failQuotes = false) {
  const coingecko = createCoinGecko({
    apiKey: 'k',
    fetch: async (input) => {
      if (failQuotes) return new Response('{}', { status: 500 })
      const url = new URL(String(input))
      const asked = url.pathname.split('/').at(-1)!.split(',')
      return Response.json(
        url.pathname.includes('/token_price/')
          ? {
              data: {
                attributes: {
                  token_prices: Object.fromEntries(asked.map((token) => [token, '2'])),
                  h24_price_change_percentage: Object.fromEntries(asked.map((token) => [token, '3'])),
                },
              },
            }
          : {
              data: asked.map((a) => ({
                attributes: { address: a, symbol: a.toUpperCase(), image_url: `https://i/${a}` },
              })),
            },
      )
    },
  })
  const deps = makeDeps({ now: () => START, coingecko })
  const app = createApp(deps)
  const feed = (token: string, cursor?: string) =>
    app.request(`/feed${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, {
      headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': '2.2.2.2' },
    })
  const page = async (token: string, cursor?: string) => (await feed(token, cursor)).json() as Promise<FeedResponse>
  const user = async (
    patch: { skrName?: string; verified?: boolean; preset?: string; hidden?: string[]; toggles?: object } = {},
  ) => {
    const id = crypto.randomUUID()
    const address = wallet()
    await deps.db`
      insert into profiles (id, address, sgt_mint, skr_name, preset, toggles, hidden_tokens, created_at)
      values (${id}, ${address}, ${patch.verified ? `mint-${id}` : null}, ${patch.skrName ?? null},
              ${patch.preset ?? 'social'}, ${patch.toggles ?? {}}, ${patch.hidden ?? []}, 'now')`
    return { id, address, token: await createSession(deps.db, id, START) }
  }
  const room = async (name: string, patch: { isPublic?: boolean; closedAt?: string | null } = {}) => {
    const id = crypto.randomUUID()
    await deps.db`
      insert into rooms (id, host_profile_id, name, radius_m, is_public, created_at, closes_at, closed_at)
      values (${id}, 'h', ${name}, 50, ${patch.isPublic !== false}, 'now', '9999-01-01T00:00:00.000Z',
              ${patch.closedAt === undefined ? at(60) : patch.closedAt})`
    return id
  }
  const visit = async (who: { id: string }, roomId: string, preset = 'social') => {
    await deps.db`
      insert into room_visits (profile_id, room_id, first_joined_at, last_preset)
      values (${who.id}, ${roomId}, ${at(0)}, ${preset})`
  }
  const shake = async (a: { id: string }, b: { id: string }, roomId: string, minutes = 5, status = 'complete') => {
    const id = crypto.randomUUID()
    await deps.db`
      insert into handshakes
        (id, wave_id, room_id, profile_a, profile_b, salt, memo, signature_a, signature_b, status, created_at)
      values (${id}, ${id}, ${roomId}, ${a.id}, ${b.id}, 's', 'm', ${`sig-a-${id}`}, ${`sig-b-${id}`}, ${status},
              ${at(minutes)})`
  }
  const metrics = async (who: { address: string }, holdings: TokenMetrics[], fetchedAt = at(0)) => {
    const data = { holdings, dna: [], valueUsd: 0, unrealizedPnlUsd: 0 }
    await deps.db`
      insert into wallet_metrics_cache (address, status, data, fetched_at)
      values (${who.address}, 'ready', ${data}, ${fetchedAt})
      on conflict (address) do update set status = excluded.status, data = excluded.data, fetched_at = excluded.fetched_at`
  }
  const badge = async (who: { id: string }, id: string, minutes: number) => {
    await deps.db`insert into badges (profile_id, badge_id, earned_at) values (${who.id}, ${id}, ${at(minutes)})`
  }
  const block = async (blocker: { id: string }, target: { address: string }) => {
    await deps.db`
      insert into blocks (blocker_profile_id, blocked_address, created_at) values (${blocker.id}, ${target.address}, 'now')`
  }
  /** A caller and a friend with one complete handshake in a closed public room. */
  const pair = async (patch: Parameters<typeof user>[0] = {}) => {
    const me = await user()
    const friend = await user(patch)
    const r = await room('Jakarta')
    await shake(me, friend, r)
    return { me, friend, r }
  }
  return { deps, feed, page, user, room, visit, shake, metrics, badge, block, pair }
}

test('each kind of item, with the actor, a stable id and the quote', async () => {
  const t = setup()
  const { me, friend, r } = await t.pair({ skrName: 'bee.skr', verified: true })
  await t.shake(friend, me, r, 6)
  await t.visit(friend, r)
  await t.metrics(friend, [holding('wif', { holdDays: 3 })])
  await t.badge(friend, 'first-handshake', 30)
  const { items, nextCursor } = await t.page(me.token)
  const actor = { address: friend.address, skrName: 'bee.skr', verified: true, demo: false }
  expect(nextCursor).toBeNull()
  expect(items).toEqual([
    { kind: 'event', id: `event:${friend.address}:${r}`, at: at(60), actor, roomId: r, roomName: 'Jakarta', met: 2 },
    { kind: 'badge', id: `badge:${friend.address}:first-handshake`, at: at(30), actor, badge: 'first-handshake' },
    {
      kind: 'holding',
      id: `holding:${friend.address}:wif`,
      at: new Date(START - 3 * DAY).toISOString(),
      actor,
      token: 'wif',
      symbol: 'WIF',
      holdDays: 3,
      quote: { token: 'wif', symbol: 'WIF', imageUrl: 'https://i/wif', priceUsd: 2, change24hPct: 3 },
    },
  ])
})

test('a CoinGecko failure gives null quote fields, not an error', async () => {
  const t = setup(true)
  const { me, friend } = await t.pair()
  await t.metrics(friend, [holding('wif', { holdDays: 3 })])
  const { items } = await t.page(me.token)
  expect(items).toMatchObject([{ kind: 'holding', quote: { token: 'wif', priceUsd: null, imageUrl: null } }])
})

test('a holding shows with 14 days or fewer, and only what the card shows', async () => {
  const t = setup()
  const { me, friend } = await t.pair({ hidden: ['hid'] })
  await t.metrics(friend, [
    holding('d14', { holdDays: 14 }),
    holding('d15', { holdDays: 15 }),
    holding('none', { holdDays: null }),
    holding('hid', { holdDays: 2 }),
    holding(USDC, { holdDays: 2 }),
  ])
  expect((await t.page(me.token)).items.map((i) => i.id)).toEqual([`holding:${friend.address}:d14`])
})

test('no holding when the holdDays or token switch is off', async () => {
  const t = setup()
  const a = await t.pair({ toggles: { holdDays: false } })
  await t.metrics(a.friend, [holding('wif', { holdDays: 2 })])
  expect((await t.page(a.me.token)).items).toEqual([])
  const b = await t.pair({ toggles: { token: false } })
  await t.metrics(b.friend, [holding('wif', { holdDays: 2 })])
  expect((await t.page(b.me.token)).items).toEqual([])
})

test('a Ghost gives no holding and no event, but still gives badges', async () => {
  const t = setup()
  const { me, friend, r } = await t.pair({ preset: 'ghost' })
  await t.visit(friend, r)
  await t.metrics(friend, [holding('wif', { holdDays: 2 })])
  await t.badge(friend, 'first-handshake', 30)
  expect((await t.page(me.token)).items.map((i) => i.kind)).toEqual(['badge'])
})

test('events: not a private room, an open room or a Ghost visit', async () => {
  const t = setup()
  const me = await t.user()
  const friend = await t.user()
  const priv = await t.room('Priv', { isPublic: false })
  const open = await t.room('Open', { closedAt: null })
  const ghost = await t.room('Ghost')
  const good = await t.room('Good')
  for (const r of [priv, open, ghost, good]) {
    await t.shake(me, friend, r)
    await t.visit(friend, r, r === ghost ? 'ghost' : 'social')
  }
  expect((await t.page(me.token)).items.map((i) => i.id)).toEqual([`event:${friend.address}:${good}`])
})

test('a person outside the network, a waiting handshake or a block gives nothing', async () => {
  const t = setup()
  const me = await t.user()
  const stranger = await t.user()
  const waiting = await t.user()
  const blocked = await t.user()
  const r = await t.room('Jakarta')
  await t.shake(me, waiting, r, 5, 'waiting')
  await t.shake(me, blocked, r)
  for (const who of [stranger, waiting, blocked]) {
    await t.visit(who, r)
    await t.badge(who, 'first-handshake', 1)
  }
  await t.block(me, blocked)
  expect((await t.page(me.token)).items).toEqual([])
  const reverse = await t.user()
  await t.shake(me, reverse, r)
  await t.badge(reverse, 'shake-25', 1)
  await t.block(reverse, me)
  expect((await t.page(me.token)).items).toEqual([])
})

test('a Ghost shows its handshake badge but not its wallet badge', async () => {
  const t = setup()
  const { me, friend } = await t.pair({ preset: 'ghost' })
  await t.metrics(friend, [holding('wif', { tier: 'diamond', holdDays: 30 })])
  await t.badge(friend, 'diamond-hands', 1)
  await t.badge(friend, 'first-handshake', 2)
  expect((await t.page(me.token)).items.map((i) => i.id)).toEqual([`badge:${friend.address}:first-handshake`])
})

test('a hidden tier hides diamond-hands', async () => {
  const t = setup()
  const { me, friend } = await t.pair({ toggles: { tier: false } })
  await t.metrics(friend, [holding('wif', { tier: 'diamond', holdDays: 30 })])
  await t.badge(friend, 'diamond-hands', 1)
  await t.badge(friend, 'shake-25', 2)
  expect((await t.page(me.token)).items.map((i) => i.id)).toEqual([`badge:${friend.address}:shake-25`])
})

test('pages of 30, newest first with a stable order, no repeat, and an opaque cursor', async () => {
  const t = setup()
  const { me, friend } = await t.pair()
  // 40 badges: ties on `at` broken by id descending
  for (let i = 0; i < 40; i++) await t.badge(friend, `b${String(i).padStart(2, '0')}`, i < 10 ? 1 : i)
  const first = await t.page(me.token)
  expect(first.items).toHaveLength(30)
  expect(first.nextCursor).toBeString()
  const second = await t.page(me.token, first.nextCursor!)
  expect(second.items).toHaveLength(10)
  expect(second.nextCursor).toBeNull()
  const all = [...first.items, ...second.items]
  expect(new Set(all.map((i) => i.id)).size).toBe(40)
  const sorted = [...all].sort((x, y) => y.at.localeCompare(x.at) || y.id.localeCompare(x.id))
  expect(all.map((i) => i.id)).toEqual(sorted.map((i) => i.id))
  expect((await t.page(me.token)).items.map((i) => i.id)).toEqual(first.items.map((i) => i.id))
})

test('a cursor that is not ours gives 400, and no session gives 401', async () => {
  const t = setup()
  const me = await t.user()
  expect((await t.feed(me.token, 'junk')).status).toBe(400)
  expect((await t.feed('nope')).status).toBe(401)
})
