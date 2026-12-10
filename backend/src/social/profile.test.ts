import { getAddressDecoder } from '@solana/kit'
import type { ProfileView, TokenMetrics } from '@tailseek/sdk'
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
  const get = (address: string, token?: string) =>
    app.request(`/profiles/${address}`, {
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-forwarded-for': '2.2.2.2' },
    })
  const view = async (address: string, token: string) => (await get(address, token)).json() as Promise<ProfileView>
  const user = (
    patch: { skrName?: string; verified?: boolean; preset?: string; toggles?: object; hidden?: string[] } = {},
  ) => {
    const id = crypto.randomUUID()
    const address = wallet()
    deps.db.run(
      'insert into profiles (id, address, sgt_mint, skr_name, preset, toggles, hidden_tokens, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        id,
        address,
        patch.verified ? `mint-${id}` : null,
        patch.skrName ?? null,
        patch.preset ?? 'social',
        JSON.stringify(patch.toggles ?? {}),
        JSON.stringify(patch.hidden ?? []),
        'now',
      ],
    )
    return { id, address, token: createSession(deps.db, id, START) }
  }
  const room = (name: string, patch: { isPublic?: boolean; closedAt?: string | null } = {}) => {
    const id = crypto.randomUUID()
    deps.db.run(
      `insert into rooms (id, host_profile_id, name, radius_m, is_public, created_at, closes_at, closed_at)
       values (?, 'h', ?, 50, ?, 'now', 'later', ?)`,
      [id, name, patch.isPublic === false ? 0 : 1, patch.closedAt === undefined ? at(60) : patch.closedAt],
    )
    return id
  }
  const visit = (who: { id: string }, roomId: string, preset = 'social') =>
    deps.db.run('insert into room_visits (profile_id, room_id, first_joined_at, last_preset) values (?, ?, ?, ?)', [
      who.id,
      roomId,
      at(0),
      preset,
    ])
  const shake = (a: { id: string }, b: { id: string }, roomId: string, minutes: number, status = 'complete') => {
    const id = crypto.randomUUID()
    deps.db.run(
      `insert into handshakes (id, wave_id, room_id, profile_a, profile_b, salt, memo, signature_a, signature_b, status, created_at)
       values (?, ?, ?, ?, ?, 's', 'm', ?, ?, ?, ?)`,
      [id, id, roomId, a.id, b.id, `sig-a-${id}`, `sig-b-${id}`, status, at(minutes)],
    )
  }
  const metrics = (who: { address: string }, holdings: TokenMetrics[]) =>
    deps.db.run(
      "insert or replace into wallet_metrics_cache (address, status, data, fetched_at) values (?, 'ready', ?, ?)",
      [
        who.address,
        JSON.stringify({
          holdings,
          dna: holdings.map((h) => ({ token: h.token, categories: ['meme'], weight: h.portfolioPct })),
          valueUsd: 0,
          unrealizedPnlUsd: 0,
        }),
        at(0),
      ],
    )
  const callerHolds = (who: { address: string }, tokens: string[]) =>
    deps.db.run("insert into token_cache (key, data, expires_at) values (?, ?, '2099-01-01T00:00:00.000Z')", [
      `holdings:${who.address}`,
      JSON.stringify(tokens.map((token) => ({ token, symbol: token.toUpperCase(), holdDays: null, isStable: false }))),
    ])
  const block = (blocker: { id: string }, target: { address: string }) =>
    deps.db.run("insert into blocks (blocker_profile_id, blocked_address, created_at) values (?, ?, 'now')", [
      blocker.id,
      target.address,
    ])
  return { deps, get, view, user, room, visit, shake, metrics, callerHolds, block }
}

test('a person of the network shows the card, the shared tokens, the events, the handshakes and the quotes', async () => {
  const { coingecko } = pricing()
  const t = setup(coingecko)
  const me = t.user()
  const b = t.user({ skrName: 'bee.skr', verified: true })
  const c = t.user()
  const r1 = t.room('Jakarta')
  const r2 = t.room('Bali')
  t.shake(me, b, r1, 5)
  t.shake(b, me, r2, 9)
  t.shake(b, c, r1, 6)
  t.shake(b, c, r2, 7)
  t.shake(b, t.user(), r2, 8, 'waiting')
  t.visit(b, r1, 'open')
  t.visit(b, r2)
  t.metrics(b, [holding('jup'), holding('wif'), holding(USDC)])
  t.callerHolds(me, ['wif', 'bonk'])

  const profile = await t.view(b.address, me.token)
  expect(profile).toMatchObject({
    address: b.address,
    verified: true,
    skrName: 'bee.skr',
    connections: 2,
    inNetwork: true,
    sharedTokens: ['wif'],
    events: [
      { roomId: r2, roomName: 'Bali', at: at(60) },
      { roomId: r1, roomName: 'Jakarta', at: at(60) },
    ].sort((x, y) => x.roomId.localeCompare(y.roomId)),
    handshakes: [
      { roomId: r2, roomName: 'Bali', at: at(9) },
      { roomId: r1, roomName: 'Jakarta', at: at(5) },
    ],
  })
  expect(profile.card?.holdings.map((h) => h.token)).toEqual(['jup', 'wif'])
  expect(profile.card?.metricsStatus).toBe('ready')
  expect(profile.quotes).toEqual([
    { token: 'jup', symbol: 'JUP', imageUrl: 'https://i/jup', priceUsd: 2, change24hPct: 3 },
    { token: 'wif', symbol: 'WIF', imageUrl: 'https://i/wif', priceUsd: 2, change24hPct: 3 },
  ])
})

test('a person outside the network shows no card and no detail', async () => {
  const t = setup()
  const me = t.user({ verified: true })
  const other = t.user({ skrName: 'a.skr', verified: true, preset: 'open' })
  t.visit(other, t.room('Jakarta'))
  t.metrics(other, [holding('wif')])
  t.callerHolds(me, ['wif'])
  expect(await t.view(other.address, me.token)).toEqual({
    inNetwork: false,
    card: null,
    sharedTokens: [],
    events: [],
    handshakes: [],
    quotes: [],
    connections: 0,
    address: other.address,
    verified: true,
    demo: false,
    skrName: 'a.skr',
  })
})

test('outside the network the name follows the room rule: Open person, switch on, verified viewer', async () => {
  const t = setup()
  const verified = t.user({ verified: true })
  const plain = t.user()
  const name = async (person: { address: string }, viewer: { token: string }) =>
    (await t.view(person.address, viewer.token)).skrName
  const open = t.user({ skrName: 'o.skr', preset: 'open' })
  const social = t.user({ skrName: 's.skr', preset: 'social', toggles: { skrName: true } })
  const off = t.user({ skrName: 'f.skr', preset: 'open', toggles: { skrName: false } })
  const ghost = t.user({ skrName: 'g.skr', preset: 'ghost', toggles: { skrName: true } })
  expect(await name(open, verified)).toBe('o.skr')
  expect(await name(open, plain)).toBeNull()
  expect(await name(social, verified)).toBeNull()
  expect(await name(off, verified)).toBeNull()
  expect(await name(ghost, verified)).toBeNull()
})

test('no background metrics build starts for a Ghost or a person with the token switch off', async () => {
  const { coingecko, state } = pricing()
  const t = setup(coingecko)
  const me = t.user()
  const ghost = t.user({ preset: 'ghost' })
  const noToken = t.user({ toggles: { token: false } })
  for (const who of [ghost, noToken]) {
    t.shake(me, who, t.room('Jakarta'), 1)
    await t.view(who.address, me.token)
  }
  await Bun.sleep(20)
  expect(state.calls).toBe(0)
})

test('a waiting handshake does not make the network, and connections count distinct people', async () => {
  const t = setup()
  const me = t.user()
  const b = t.user()
  const r = t.room('Jakarta')
  t.shake(me, b, r, 1, 'waiting')
  expect((await t.view(b.address, me.token)).inNetwork).toBe(false)
  const others = [t.user(), t.user()]
  for (const o of others) t.shake(b, o, r, 2)
  t.shake(o0(others), b, r, 3)
  expect((await t.view(b.address, me.token)).connections).toBe(2)
})
const o0 = (list: { id: string }[]) => list[0]!

test('a Ghost of the network has no card, no shared tokens and no quotes, and no event of a Ghost visit', async () => {
  const t = setup()
  const me = t.user()
  const g = t.user({ preset: 'ghost' })
  const r = t.room('Jakarta')
  t.shake(me, g, r, 1)
  t.visit(g, r, 'ghost')
  t.metrics(g, [holding('wif')])
  t.callerHolds(me, ['wif'])
  const profile = await t.view(g.address, me.token)
  expect(profile).toMatchObject({ inNetwork: true, card: null, sharedTokens: [], events: [], quotes: [] })
  expect(profile.handshakes).toHaveLength(1)
})

test('the card shows no hidden token, no stablecoin and no field whose switch is off', async () => {
  const t = setup(pricing().coingecko)
  const me = t.user()
  const b = t.user({ hidden: ['secret'], toggles: { tier: false, holdDays: false, narrativeDna: false } })
  const r = t.room('Jakarta')
  t.shake(me, b, r, 1)
  t.metrics(b, [holding('wif', { tier: 'diamond', dipBuyer: true }), holding('secret'), holding(USDC)])
  t.callerHolds(me, ['secret', USDC, 'wif'])
  const profile = await t.view(b.address, me.token)
  expect(profile.card?.holdings).toEqual([
    { token: 'wif', symbol: 'WIF', portfolioPct: 40, vsEntry: 1.5, drawdown: 20, dipBuyer: true, neverSold: true },
  ])
  expect(profile.card?.narrativeDna).toEqual([])
  expect(profile.sharedTokens).toEqual(['wif'])
  expect(profile.quotes.map((q) => q.token)).toEqual(['wif'])
  // The badge of a hidden tier is hidden too; the dip buyer switch is on, so its badge stays.
  expect(profile.card?.badges.map((badge) => badge.id)).toEqual(['dip-buyer'])
})

test('with the token switch off the card has no holdings, no shared tokens and no quotes', async () => {
  const t = setup()
  const me = t.user()
  const b = t.user({ toggles: { token: false } })
  t.shake(me, b, t.room('Jakarta'), 1)
  t.metrics(b, [holding('wif')])
  t.callerHolds(me, ['wif'])
  expect(await t.view(b.address, me.token)).toMatchObject({
    card: { holdings: [] },
    sharedTokens: [],
    quotes: [],
  })
})

test('the same 404 answers an unknown address, a block in either direction and the address of the caller', async () => {
  const t = setup()
  const me = t.user()
  const blockedByMe = t.user()
  const blocksMe = t.user()
  t.block(me, blockedByMe)
  t.block(blocksMe, me)
  const r = t.room('Jakarta')
  t.shake(me, blockedByMe, r, 1)
  t.shake(me, blocksMe, r, 2)
  const answers = await Promise.all(
    [wallet(), blockedByMe.address, blocksMe.address, me.address].map(async (address) => {
      const response = await t.get(address, me.token)
      return [response.status, await response.json()]
    }),
  )
  for (const answer of answers) expect(answer).toEqual(answers[0]!)
  expect(answers[0]![0]).toBe(404)
  expect((answers[0]![1] as { error: string }).error).toBe('not_found')
})

test('the profile needs a session', async () => {
  const t = setup()
  expect((await t.get(t.user().address)).status).toBe(401)
})

test('events are closed public rooms where the person was no Ghost, newest first, at most 20', async () => {
  const t = setup()
  const me = t.user()
  const b = t.user()
  t.shake(me, b, t.room('Shared'), 1)
  t.visit(b, t.room('Open now', { closedAt: null }))
  t.visit(b, t.room('Private', { isPublic: false }))
  t.visit(b, t.room('Ghosted'), 'ghost')
  for (let i = 0; i < 21; i++) t.visit(b, t.room(`Room ${i}`, { closedAt: at(100 + i) }))
  const { events } = await t.view(b.address, me.token)
  expect(events).toHaveLength(20)
  expect(events[0]).toMatchObject({ roomName: 'Room 20', at: at(120) })
  expect(events.map((event) => event.roomName)).not.toContain('Ghosted')
  expect(events.map((event) => event.roomName)).not.toContain('Private')
  expect(events.map((event) => event.roomName)).not.toContain('Open now')
})

test('a CoinGecko failure gives null quotes and no error, and the shared tokens stay empty without a holdings read', async () => {
  const t = setup()
  const me = t.user()
  const b = t.user()
  t.shake(me, b, t.room('Jakarta'), 1)
  t.metrics(b, [holding('wif')])
  const response = await t.get(b.address, me.token)
  expect(response.status).toBe(200)
  const profile = (await response.json()) as ProfileView
  expect(profile.quotes).toEqual([{ token: 'wif', symbol: 'WIF', imageUrl: null, priceUsd: null, change24hPct: null }])
  expect(profile.sharedTokens).toEqual([])
})

test('quotes are cached for 5 minutes', async () => {
  const { coingecko, state } = pricing()
  const t = setup(coingecko)
  const me = t.user()
  const b = t.user()
  t.shake(me, b, t.room('Jakarta'), 1)
  t.metrics(b, [holding('wif')])
  t.callerHolds(me, ['wif'])
  await t.view(b.address, me.token)
  const calls = state.calls
  expect(calls).toBe(2)
  await t.view(b.address, me.token)
  expect(state.calls).toBe(calls)
})
