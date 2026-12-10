import { getAddressDecoder } from '@solana/kit'
import type { RecapResponse, TokenMetrics } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { createCoinGecko } from '../metrics/coingecko'
import { STABLE_MINTS } from '../metrics/holdings'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-09T10:00:00Z')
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

/** A CoinGecko that prices every token at 2 USD, +3 %, with a logo, and counts its calls. */
function pricing() {
  const state = { calls: 0 }
  const coingecko = createCoinGecko({
    apiKey: 'k',
    fetch: async (input) => {
      state.calls++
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
  return { coingecko, state }
}

function setup(coingecko?: ReturnType<typeof pricing>['coingecko']) {
  const deps = makeDeps({ now: () => START, coingecko })
  const app = createApp(deps)
  const get = (roomId: string, token?: string) =>
    app.request(`/rooms/${roomId}/recap`, {
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-forwarded-for': '2.2.2.2' },
    })
  const view = async (roomId: string, token: string) => (await get(roomId, token)).json() as Promise<RecapResponse>
  const user = async (
    patch: { skrName?: string; verified?: boolean; preset?: string; toggles?: object; hidden?: string[] } = {},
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
      values (${id}, 'h', ${name}, 50, ${patch.isPublic !== false}, ${at(0)}, '9999-01-01T00:00:00.000Z',
              ${patch.closedAt === undefined ? at(60) : patch.closedAt})`
    return id
  }
  const visit = (who: { id: string }, roomId: string, preset = 'social') =>
    deps.db`insert into room_visits (profile_id, room_id, first_joined_at, last_preset)
            values (${who.id}, ${roomId}, ${at(0)}, ${preset})`
  const shake = (a: { id: string }, b: { id: string }, roomId: string, minutes: number, status = 'complete') => {
    const id = crypto.randomUUID()
    return deps.db`
      insert into handshakes (id, wave_id, room_id, profile_a, profile_b, salt, memo, signature_a, signature_b, status, created_at)
      values (${id}, ${id}, ${roomId}, ${a.id}, ${b.id}, 's', 'm', ${`sig-a-${id}`}, ${`sig-b-${id}`}, ${status}, ${at(minutes)})`
  }
  const metrics = (who: { address: string }, holdings: TokenMetrics[]) =>
    deps.db`
      insert into wallet_metrics_cache (address, status, data, fetched_at)
      values (${who.address}, 'ready',
              ${{
                holdings,
                dna: holdings.map((h) => ({ token: h.token, categories: ['meme'], weight: h.portfolioPct })),
                valueUsd: 0,
                unrealizedPnlUsd: 0,
              }},
              ${at(0)})
      on conflict (address) do update
        set status = excluded.status, data = excluded.data, fetched_at = excluded.fetched_at`
  const callerHolds = (who: { address: string }, tokens: string[]) =>
    deps.db`
      insert into token_cache (key, data, expires_at)
      values (${`holdings:${who.address}`},
              ${tokens.map((token) => ({ token, symbol: token.toUpperCase(), holdDays: null, isStable: false }))},
              '2099-01-01T00:00:00.000Z')`
  const block = (blocker: { id: string }, target: { address: string }) =>
    deps.db`insert into blocks (blocker_profile_id, blocked_address, created_at)
            values (${blocker.id}, ${target.address}, 'now')`
  const snapshot = (roomId: string, data: object) =>
    deps.db`insert into room_snapshots (room_id, recorded_at, data)
            values (${roomId}, ${at(30)}, ${{ memberCount: 3, ghostCount: 0, fearGreed: null, ...data }})`
  return { snapshot, deps, get, view, user, room, visit, shake, metrics, callerHolds, block }
}

const bag = [
  { token: 'a', symbol: 'A', holders: 5, avgHoldDays: 3 },
  { token: 'b', symbol: 'B', holders: 4, avgHoldDays: null },
  { token: 'c', symbol: 'C', holders: 3, avgHoldDays: 1 },
  { token: 'd', symbol: 'D', holders: 3, avgHoldDays: 1 },
]

test('a closed room gives the snapshot numbers, the first 3 tokens with quotes, the handshakes and the people met', async () => {
  const { coingecko } = pricing()
  const t = setup(coingecko)
  const me = await t.user()
  const bob = await t.user({ skrName: 'bob.skr', verified: true })
  const eve = await t.user()
  const r = await t.room('Pitch', { isPublic: false })
  await t.deps.write((tx) => tx`update rooms set description = 'Demo day' where id = ${r}`)
  for (const p of [me, bob, eve]) await t.visit(p, r)
  await t.shake(me, bob, r, 5)
  await t.shake(bob, eve, r, 6)
  await t.shake(me, eve, r, 7, 'waiting')
  await t.snapshot(r, { sharedBag: bag, roomPnlPct: 4.5, pulsePct: -1.2 })
  const res = await t.view(r, me.token)
  expect(res.room).toEqual({
    id: r,
    name: 'Pitch',
    description: 'Demo day',
    isPublic: false,
    createdAt: at(0),
    closedAt: at(60),
  })
  expect(res.peakMembers).toBe(3)
  expect(res.handshakes).toBe(2)
  expect(res.topTokens.map((x) => x.token)).toEqual(['a', 'b', 'c'])
  expect(res.topTokens[0]!.quote).toEqual({
    token: 'a',
    symbol: 'A',
    imageUrl: 'https://i/a',
    priceUsd: 2,
    change24hPct: 3,
  })
  expect([res.roomPnlPct, res.pulsePct]).toEqual([4.5, -1.2])
  expect(res.you).toEqual({
    handshakes: 1,
    met: [{ address: bob.address, skrName: 'bob.skr', verified: true, demo: false }],
  })
  // bob is in your network, so he is named as in you.met
  expect(res.topHandshaker).toEqual({ address: bob.address, skrName: 'bob.skr', handshakes: 2, demo: false })
})

test('an open room answers too, and a room with no snapshot gives empty numbers', async () => {
  const t = setup()
  const me = await t.user()
  const r = await t.room('Live', { closedAt: null })
  await t.visit(me, r)
  const res = await t.view(r, me.token)
  expect(res.room.closedAt).toBeNull()
  expect(res).toMatchObject({
    peakMembers: 0,
    handshakes: 0,
    topTokens: [],
    roomPnlPct: null,
    pulsePct: null,
    topHandshaker: null,
  })
  expect(res.you).toEqual({ handshakes: 0, met: [] })
})

test('a caller who never joined, or an unknown room, gets 404', async () => {
  const t = setup()
  const me = await t.user()
  const r = await t.room('Pitch')
  expect((await t.get(r, me.token)).status).toBe(404)
  expect((await t.get('nope', me.token)).status).toBe(404)
  expect((await t.get(r)).status).toBe(401)
})

test('a Ghost is not the top handshaker, and a block hides a person from the caller', async () => {
  const t = setup()
  const me = await t.user()
  const ghost = await t.user()
  const bob = await t.user()
  const blocked = await t.user()
  const r = await t.room('Pitch')
  await t.visit(me, r)
  await t.visit(ghost, r, 'ghost')
  await t.visit(bob, r)
  await t.visit(blocked, r)
  for (const m of [5, 6, 7]) await t.shake(ghost, bob, r, m)
  await t.shake(bob, blocked, r, 8)
  await t.shake(me, blocked, r, 9)
  await t.shake(me, bob, r, 10)
  expect((await t.view(r, me.token)).topHandshaker).toMatchObject({ address: bob.address })
  await t.block(me, blocked)
  const res = await t.view(r, me.token)
  expect(res.you.met.map((p) => p.address)).toEqual([bob.address])
  expect(res.you.handshakes).toBe(1)
  await t.block(me, bob)
  const none = await t.view(r, me.token)
  expect(none.topHandshaker).toMatchObject({ address: me.address })
  expect(none.you).toEqual({ handshakes: 0, met: [] })
})

test('the top handshaker shows a name only when Open then and now, with the switch on and a verified viewer', async () => {
  const t = setup()
  const me = await t.user({ verified: true })
  const bob = await t.user({ preset: 'open', skrName: 'bob.skr' })
  const r = await t.room('Pitch')
  for (const p of [me, bob]) await t.visit(p, r, p === bob ? 'open' : 'social')
  // bob shakes two others, not the viewer: outside your network the room rule names him
  const carol = await t.user()
  const dave = await t.user()
  for (const p of [carol, dave]) await t.visit(p, r)
  await t.shake(carol, bob, r, 4)
  await t.shake(dave, bob, r, 5)
  expect((await t.view(r, me.token)).topHandshaker).toEqual({
    address: bob.address,
    skrName: 'bob.skr',
    handshakes: 2,
    demo: false,
  })
  await t.deps.db`update profiles set toggles = ${{ skrName: false }} where id = ${bob.id}`
  expect((await t.view(r, me.token)).topHandshaker?.skrName).toBeNull()
  await t.deps.db`update profiles set toggles = '{}' where id = ${bob.id}`
  const unverified = await t.user()
  await t.visit(unverified, r)
  expect((await t.view(r, unverified.token)).topHandshaker?.skrName).toBeNull()
  // was Open in the room, now Social with no explicit toggle saved
  await t.deps.db`update profiles set preset = 'social' where id = ${bob.id}`
  expect((await t.view(r, me.token)).topHandshaker).toEqual({
    address: bob.address,
    skrName: null,
    handshakes: 2,
    demo: false,
  })
})

test('the caller as the top handshaker is named, also with a Social card that hides the name from others', async () => {
  const t = setup()
  const me = await t.user({ skrName: 'me.skr' })
  const bob = await t.user()
  const r = await t.room('Pitch')
  for (const p of [me, bob]) await t.visit(p, r)
  await t.shake(me, bob, r, 4)
  const carol = await t.user()
  await t.visit(carol, r)
  await t.shake(me, carol, r, 5)
  expect((await t.view(r, me.token)).topHandshaker).toEqual({
    address: me.address,
    skrName: 'me.skr',
    handshakes: 2,
    demo: false,
  })
  // Someone outside your network still sees the room rule.
  const dave = await t.user({ verified: true })
  await t.visit(dave, r)
  expect((await t.view(r, dave.token)).topHandshaker?.skrName).toBeNull()
})

test('a member who is a Ghost now is skipped, even when the visit says Social', async () => {
  const t = setup()
  const me = await t.user()
  const bob = await t.user()
  const ghost = await t.user()
  const r = await t.room('Pitch')
  for (const p of [me, bob, ghost]) await t.visit(p, r)
  await t.shake(ghost, bob, r, 5)
  await t.shake(ghost, me, r, 6)
  const carol = await t.user()
  await t.visit(carol, r)
  await t.shake(carol, bob, r, 7)
  await t.deps.db`update profiles set preset = 'ghost' where id = ${ghost.id}`
  expect((await t.view(r, me.token)).topHandshaker).toMatchObject({ address: bob.address, handshakes: 2 })
})

test('a top handshaker in your network is named as in you.met, even where a room would hide the name', async () => {
  const t = setup()
  const me = await t.user()
  const rina = await t.user({ preset: 'social', skrName: 'rina.skr' })
  const budi = await t.user()
  const r = await t.room('Pitch')
  for (const p of [me, rina, budi]) await t.visit(p, r)
  await t.shake(rina, budi, r, 4)
  await t.shake(me, rina, r, 5)
  const res = await t.view(r, me.token)
  expect(res.topHandshaker).toEqual({ address: rina.address, skrName: 'rina.skr', handshakes: 2, demo: false })
  expect(res.you.met.map((p) => p.skrName)).toEqual(['rina.skr'])
})
