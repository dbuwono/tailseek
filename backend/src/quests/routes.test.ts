import { getAddressDecoder, getBase58Decoder } from '@solana/kit'
import type { Tier, WsServerMessage } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import type { WalletMetrics } from '../metrics/engine'
import { holding } from '../rooms/test-members'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-09T10:00:00Z')
const CENTER = { lat: -6.2, lng: 106.8166 }
const GOOD_FIX = { lat: -6.19991, lng: 106.8166, accuracyM: 10, mocked: false }

type User = { id: string; address: string; token: string }

/** A fresh app whose memo check passes every transaction. `sent` keeps every socket message by profile. */
function setup() {
  const state = { clock: START }
  const deps = makeDeps({ now: () => state.clock, memos: async () => 'ok' })
  const sent: { profileId: string; message: WsServerMessage }[] = []
  const hubSend = deps.hub.send
  deps.hub.send = (profileId, message) => {
    sent.push({ profileId, message })
    hubSend(profileId, message)
  }
  const app = createApp(deps)
  const send = (method: string, path: string, body?: unknown, token?: string) =>
    app.request(path, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '2.2.2.2',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const json = async (method: string, path: string, body?: unknown, token?: string) =>
    (await send(method, path, body, token)).json()
  const user = ({ verified = false } = {}): User => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    deps.db.run('insert into profiles (id, address, sgt_mint, created_at) values (?, ?, ?, ?)', [
      id,
      address,
      verified ? `mint-${id}` : null,
      'now',
    ])
    return { id, address, token: createSession(deps.db, id, state.clock) }
  }
  /** A room with the users in it; then each user gets its metrics, after the background scans of the join ended. */
  const room = async (people: [User, WalletMetrics, string?][]) => {
    const body = { name: 'Solana meetup', ...CENTER, radiusM: 50, isPublic: false }
    const roomId = (await json('POST', '/rooms', body, people[0]![0].token)).roomId as string
    for (const [who, , preset = 'social'] of people)
      await send('POST', `/rooms/${roomId}/join`, { ...GOOD_FIX, preset }, who.token)
    await flush()
    for (const [who, metrics] of people) deps.live.setMetrics(who.id, structuredClone(metrics))
    await flush()
    deps.live.sweep()
    return roomId
  }
  /** The two steps up to the memo: a wave, its accept and the handshake. Returns the handshake ID. */
  const start = async (roomId: string, a: User, b: User) => {
    const { waveId } = await json('POST', `/rooms/${roomId}/waves`, { to: b.address }, a.token)
    await send('POST', `/waves/${waveId}/accept`, undefined, b.token)
    return (await json('POST', '/handshakes', { waveId }, a.token)).handshakeId as string
  }
  const confirm = (handshakeId: string, who: User) =>
    json('POST', `/handshakes/${handshakeId}/confirm`, { txSignature: signature() }, who.token)
  /** A complete handshake between two members of the room. */
  const shake = async (roomId: string, a: User, b: User) => {
    const handshakeId = await start(roomId, a, b)
    await confirm(handshakeId, a)
    expect(await confirm(handshakeId, b)).toEqual({ status: 'complete' })
    return handshakeId
  }
  const quests = async (roomId: string, who: User) =>
    Object.fromEntries(
      (
        (await json('GET', `/rooms/${roomId}/quests`, undefined, who.token)).quests as {
          id: string
          progress: number
        }[]
      ).map((quest) => [quest.id, quest.progress]),
    )
  const badges = async (who: User) =>
    ((await json('GET', '/me/card', undefined, who.token)).badges as { id: string }[]).map((badge) => badge.id).sort()
  const messages = (who: User) =>
    sent.filter(({ profileId, message }) => profileId === who.id && message.t === 'quest').map(({ message }) => message)
  /** Sets the privacy of a user: the preset, the switches that differ from the preset, and the hidden tokens. */
  const privacy = (who: User, preset: string, toggles = {}, hiddenTokens: string[] = []) =>
    send('PUT', '/me/privacy', { preset, toggles, autoApprove: false, hiddenTokens }, who.token)
  return { state, deps, sent, send, json, user, room, start, confirm, shake, quests, badges, messages, privacy }
}

const flush = () => Bun.sleep(150)
const signature = (): string => getBase58Decoder().decode(crypto.getRandomValues(new Uint8Array(64)))
const errorOf = async (response: Response) => [response.status, (await response.json()).error]

/** Wallet metrics with the given holdings (token and tier) and Narrative DNA categories, top first. */
function wallet(holdings: [string, Tier][] = [], categories: string[] = []): WalletMetrics {
  return {
    holdings: holdings.map(([token, tier]) => ({ ...holding(token), tier })),
    dna: categories.map((category, index) => ({ token: `t${index}`, categories: [category], weight: 10 - index })),
    valueUsd: 0,
    unrealizedPnlUsd: 0,
  }
}

test('My card earns the wallet badges once from a ready read, and keeps them when the metrics change', async () => {
  const t = setup()
  const a = t.user()
  const store = (metrics: WalletMetrics, status = 'ready') =>
    t.deps.db.run(
      'insert or replace into wallet_metrics_cache (address, status, data, fetched_at) values (?, ?, ?, ?)',
      [a.address, status, JSON.stringify(metrics), new Date(t.state.clock).toISOString()],
    )
  const card = async () => (await t.json('GET', '/me/card', undefined, a.token)).badges
  const held = (tier: Tier, dipBuyer: boolean): WalletMetrics => ({
    ...wallet(),
    holdings: [{ ...holding('wif'), tier, dipBuyer }],
  })
  store(held('diamond', true), 'partial')
  expect(await card()).toEqual([])
  t.state.clock += 16 * 60_000
  expect(await card()).toEqual([])
  t.state.clock -= 16 * 60_000
  store(held('paper', false))
  expect(await card()).toEqual([])
  store(held('paper', true))

  expect(await card()).toEqual([{ id: 'dip-buyer', earnedAt: '2026-12-09T10:00:00.000Z' }])
  t.state.clock += 60_000
  store(held('diamond', false))
  expect(await card()).toEqual([
    { id: 'dip-buyer', earnedAt: '2026-12-09T10:00:00.000Z' },
    { id: 'diamond-hands', earnedAt: '2026-12-09T10:01:00.000Z' },
  ])
  t.state.clock += 60_000
  store(held('paper', false))

  expect(await card()).toEqual([
    { id: 'dip-buyer', earnedAt: '2026-12-09T10:00:00.000Z' },
    { id: 'diamond-hands', earnedAt: '2026-12-09T10:01:00.000Z' },
  ])
})
