import { getAddressDecoder } from '@solana/kit'
import type { WsServerMessage } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import type { Push } from '../push/fcm'
import { makeDeps } from '../test-deps'
import { handshakeMemo, type MemoResult } from './memo'

const START = Date.parse('2026-12-09T10:00:00Z')
const CENTER = { lat: -6.2, lng: 106.8166 }
const GOOD_FIX = { lat: -6.19991, lng: 106.8166, accuracyM: 10, mocked: false }
const MINUTE = 60_000

type Tx = { memo: string | string[]; signer: string; failed?: boolean }

/**
 * A fresh app with a clock the test moves. `txs` is the fake devnet: a signature maps to the memos and the signer of
 * its transaction, and `rpcDown` makes every read fail. While `gate` is set, each read waits for it. `sent` keeps
 * every socket message by profile. `timers` keeps each `later` run (the demo accept) for the test to start.
 */
function setup() {
  const state = { clock: START, rpcDown: false, reads: 0, gate: null as Promise<void> | null }
  const timers: { run: () => Promise<void>; ms: number }[] = []
  const txs = new Map<string, Tx>()
  const memos = async (signature: string, memo: string, signer: string): Promise<MemoResult> => {
    state.reads++
    if (state.gate) await state.gate
    if (state.rpcDown) return 'rpc_error'
    const tx = txs.get(signature)
    if (!tx) return 'not_found'
    if (tx.failed) return 'failed'
    if (![tx.memo].flat().includes(memo)) return 'wrong_memo'
    return tx.signer === signer ? 'ok' : 'wrong_signer'
  }
  const pushes: { kind: string; to: string; from: { address: string; skrName: string | null }; roomId: string }[] = []
  const ring =
    (kind: string): Push['wave'] =>
    (to, from, roomId) =>
      void pushes.push({ kind, to, from, roomId })
  const push: Push = {
    dm() {},
    wave: ring('wave'),
    waveApproved: ring('wave_approved'),
    waveAccepted: ring('wave_accepted'),
    handshake: ring('handshake'),
  }
  const deps = makeDeps({ now: () => state.clock, memos, push, later: (run, ms) => void timers.push({ run, ms }) })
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
  const user = async ({
    verified = false,
    autoApprove = false,
    skrName = null as string | null,
    demo = false,
  } = {}) => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    await deps.db`
      insert into profiles (id, address, sgt_mint, skr_name, auto_approve, demo, created_at)
      values (${id}, ${address}, ${verified ? `mint-${id}` : null}, ${skrName}, ${autoApprove}, ${demo}, 'now')`
    return { id, address, token: await createSession(deps.db, id, state.clock) }
  }
  const preset = async (who: { id: string }, value: 'ghost' | 'social') =>
    deps.write(async (tx) => {
      await tx`update profiles set preset = ${value} where id = ${who.id}`
      await deps.live.refresh(tx, who.id)
    })
  const room = async (host: { token: string }) => {
    const body = { name: 'Solana meetup', ...CENTER, radiusM: 50, isPublic: false }
    return (await (await send('POST', '/rooms', body, host.token)).json()).roomId as string
  }
  const join = (roomId: string, who: { token: string }, preset = 'social', meetPoint?: string) =>
    send('POST', `/rooms/${roomId}/join`, { ...GOOD_FIX, preset, ...(meetPoint ? { meetPoint } : {}) }, who.token)
  const wave = (roomId: string, from: { token: string }, to: { address: string }) =>
    send('POST', `/rooms/${roomId}/waves`, { to: to.address }, from.token)
  const messages = (who: { id: string }, t: WsServerMessage['t']) =>
    sent.filter(({ profileId, message }) => profileId === who.id && message.t === t).map(({ message }) => message)
  return { state, timers, deps, txs, send, user, preset, room, join, wave, messages, pushes }
}

const block = async (t: ReturnType<typeof setup>, who: { id: string }, whom: { address: string }) => {
  await t.deps.db`
    insert into blocks (blocker_profile_id, blocked_address, created_at) values (${who.id}, ${whom.address}, 'now')`
}

const json = async (response: Response) => [response.status, await response.json()]
const errorOf = async (response: Response) => [response.status, (await response.json()).error]

/** A room with two Social members, `a` and `b`, both joined. */
async function pair(t: ReturnType<typeof setup>, b: Parameters<ReturnType<typeof setup>['user']>[0] = {}) {
  const a = await t.user()
  const other = await t.user(b)
  const roomId = await t.room(a)
  await t.join(roomId, a, 'social', 'by the stage')
  await t.join(roomId, other, 'social', 'at the bar')
  return { a, b: other, roomId }
}

test('a wave to a visible member is pending, and the target gets a wave message', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const [status, body] = await json(await t.wave(roomId, a, b))
  expect(status).toBe(200)
  expect(body.status).toBe('pending')
  expect(body.waveId).toMatch(/^[0-9a-f]{32}$/)
  expect(t.messages(b, 'wave')).toEqual([{ t: 'wave', waveId: body.waveId, from: a.address }])
})

test('a second wave to the same member gives the same wave and no second message', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const first = await (await t.wave(roomId, a, b)).json()
  const second = await (await t.wave(roomId, a, b)).json()
  expect(second).toEqual(first)
  expect(t.messages(b, 'wave')).toHaveLength(1)
})

test('a sixth pending wave gets 429 too_many_waves, and an expired wave does not count', async () => {
  const t = setup()
  const a = await t.user()
  const roomId = await t.room(a)
  await t.join(roomId, a)
  const others = await Promise.all(Array.from({ length: 7 }, () => t.user()))
  for (const other of others) await t.join(roomId, other)
  const waveIds: string[] = []
  for (const other of others.slice(0, 5)) {
    const response = await t.wave(roomId, a, other)
    expect(response.status).toBe(200)
    waveIds.push((await response.json()).waveId)
  }
  expect(await errorOf(await t.wave(roomId, a, others[5]!))).toEqual([429, 'too_many_waves'])
  await t.send('POST', `/waves/${waveIds[0]}/decline`, undefined, others[0]!.token)
  expect((await t.wave(roomId, a, others[5]!)).status).toBe(200)
  expect(await errorOf(await t.wave(roomId, a, others[6]!))).toEqual([429, 'too_many_waves'])
  t.state.clock += 10 * MINUTE
  expect((await t.wave(roomId, a, others[6]!)).status).toBe(200)
})

test('a wave to a Ghost, a blocked member, yourself or a stranger gets 404 not_found; a non-member gets 403', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const ghost = await t.user()
  await t.join(roomId, ghost, 'ghost')
  const blocked = await t.user()
  await t.join(roomId, blocked)
  await block(t, blocked, a)
  await t.deps.write((tx) => t.deps.live.refresh(tx, blocked.id))
  const outsider = await t.user()
  expect(await errorOf(await t.wave(roomId, a, ghost))).toEqual([404, 'not_found'])
  expect(await errorOf(await t.wave(roomId, a, blocked))).toEqual([404, 'not_found'])
  expect(await errorOf(await t.wave(roomId, a, a))).toEqual([404, 'not_found'])
  expect(await errorOf(await t.wave(roomId, a, outsider))).toEqual([404, 'not_found'])
  expect(await errorOf(await t.wave(roomId, outsider, b))).toEqual([403, 'forbidden'])
  expect(await errorOf(await t.send('POST', `/rooms/${roomId}/waves`, { to: 42 }, a.token))).toEqual([
    400,
    'bad_request',
  ])
  expect(t.messages(ghost, 'wave')).toEqual([])
})

test('a Ghost cannot send a wave, so no wave shows the address of a Ghost', async () => {
  const t = setup()
  const { b, roomId } = await pair(t)
  const ghost = await t.user()
  await t.join(roomId, ghost, 'ghost')
  expect(await errorOf(await t.wave(roomId, ghost, b))).toEqual([403, 'forbidden'])
  expect(t.messages(b, 'wave')).toEqual([])
})

test('auto-approve only when the target turned it on and the requester is verified', async () => {
  const t = setup()
  const a = await t.user({ verified: true, skrName: 'alice.skr' })
  const plain = await t.user()
  const auto = await t.user({ autoApprove: true, skrName: 'bob.skr' })
  const roomId = await t.room(a)
  await t.join(roomId, a, 'social', 'by the stage')
  await t.join(roomId, plain)
  await t.join(roomId, auto, 'social', 'at the bar')
  expect((await (await t.wave(roomId, a, plain)).json()).status).toBe('pending')
  expect((await (await t.wave(roomId, plain, auto)).json()).status).toBe('pending')
  const { waveId, status, contact } = await (await t.wave(roomId, a, auto)).json()
  expect(status).toBe('accepted')
  expect(contact).toEqual({ address: auto.address, skrName: 'bob.skr', meetPoint: 'at the bar', demo: false })
  expect(t.messages(a, 'wave_accepted')).toEqual([
    {
      t: 'wave_accepted',
      waveId,
      contact: { address: auto.address, skrName: 'bob.skr', meetPoint: 'at the bar', demo: false },
    },
  ])
  expect(t.messages(auto, 'wave_accepted')).toEqual([
    {
      t: 'wave_accepted',
      waveId,
      contact: { address: a.address, skrName: 'alice.skr', meetPoint: 'by the stage', demo: false },
    },
  ])
})

test('only the target accepts; both get the contact of the other; a second accept gives the same', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  expect(await errorOf(await t.send('POST', `/waves/${waveId}/accept`, undefined, a.token))).toEqual([404, 'not_found'])
  const accepted = await json(await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token))
  expect(accepted).toEqual([
    200,
    { contact: { address: a.address, skrName: null, meetPoint: 'by the stage', demo: false } },
  ])
  expect(t.messages(a, 'wave_accepted')).toEqual([
    {
      t: 'wave_accepted',
      waveId,
      contact: { address: b.address, skrName: null, meetPoint: 'at the bar', demo: false },
    },
  ])
  expect((await t.send('POST', `/waves/${waveId}/decline`, undefined, b.token)).status).toBe(204)
  expect(await json(await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token))).toEqual(accepted)
  expect(t.messages(a, 'wave_accepted')).toHaveLength(1)
  expect(await (await t.wave(roomId, a, b)).json()).toEqual({
    waveId,
    status: 'accepted',
    contact: { address: b.address, skrName: null, meetPoint: 'at the bar', demo: false },
  })
  expect(t.messages(b, 'wave')).toHaveLength(1)
  t.state.clock += 10 * MINUTE
  expect((await (await t.wave(roomId, a, b)).json()).waveId).toBe(waveId)
})

test('a wave older than 10 minutes cannot be accepted: 410 wave_expired', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  t.state.clock += 10 * MINUTE
  expect(await errorOf(await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token))).toEqual([
    410,
    'wave_expired',
  ])
})

test('a declined wave looks pending to its sender until it expires; it and a wave across a block cannot be accepted', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const first = (await (await t.wave(roomId, a, b)).json()).waveId
  expect((await t.send('POST', `/waves/${first}/decline`, undefined, b.token)).status).toBe(204)
  expect((await t.send('POST', `/waves/${first}/decline`, undefined, b.token)).status).toBe(204)
  expect(await errorOf(await t.send('POST', `/waves/${first}/accept`, undefined, b.token))).toEqual([404, 'not_found'])
  expect(await errorOf(await t.send('POST', `/waves/${first}/decline`, undefined, a.token))).toEqual([404, 'not_found'])
  expect(await (await t.wave(roomId, a, b)).json()).toEqual({ waveId: first, status: 'pending', contact: null })
  expect(t.messages(b, 'wave')).toHaveLength(1)
  t.state.clock += 10 * MINUTE
  const second = (await (await t.wave(roomId, a, b)).json()).waveId
  expect(second).not.toBe(first)
  await block(t, a, b)
  expect(await errorOf(await t.send('POST', `/waves/${second}/accept`, undefined, b.token))).toEqual([404, 'not_found'])
  expect(t.messages(a, 'wave_accepted')).toEqual([])
})

/** An accepted wave between `a` and `b`, and the handshake that `a` starts for it. */
async function handshake(t: ReturnType<typeof setup>) {
  const people = await pair(t)
  const { waveId } = await (await t.wave(people.roomId, people.a, people.b)).json()
  await t.send('POST', `/waves/${waveId}/accept`, undefined, people.b.token)
  const [status, body] = await json(await t.send('POST', '/handshakes', { waveId }, people.a.token))
  expect(status).toBe(200)
  return { ...people, waveId, handshakeId: body.handshakeId as string, memo: body.memo as string }
}

const confirm = (t: ReturnType<typeof setup>, handshakeId: string, who: { token: string }, txSignature: unknown) =>
  t.send('POST', `/handshakes/${handshakeId}/confirm`, { txSignature }, who.token)

const SIG_A = '5'.repeat(87)
const SIG_B = '4'.repeat(87)
const SIG_C = '3'.repeat(87)

test('a handshake needs an accepted wave of the caller, and the same wave gives the same handshake', async () => {
  const t = setup()
  const { a, b, roomId, waveId, handshakeId, memo } = await handshake(t)
  expect(memo).toMatch(/^lt1:[0-9a-f]{64}$/)
  expect(memo).not.toBe(handshakeMemo(roomId, a.address, b.address, ''))
  expect(await json(await t.send('POST', '/handshakes', { waveId }, b.token))).toEqual([200, { handshakeId, memo }])
  const stranger = await t.user()
  expect(await errorOf(await t.send('POST', '/handshakes', { waveId }, stranger.token))).toEqual([404, 'not_found'])
  const c = await t.user()
  await t.join(roomId, c)
  const pending = (await (await t.wave(roomId, c, a)).json()).waveId
  expect(await errorOf(await t.send('POST', '/handshakes', { waveId: pending }, a.token))).toEqual([404, 'not_found'])
  const [row] = await t.deps.db<{ salt: string }[]>`select salt from handshakes where id = ${handshakeId}`
  expect(row!.salt).toMatch(/^[0-9a-f]{32}$/)
  expect(memo).toBe(handshakeMemo(roomId, a.address, b.address, row!.salt))
})

test('people who blocked each other after the accept cannot start a handshake', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token)
  await block(t, b, a)
  expect(await errorOf(await t.send('POST', '/handshakes', { waveId }, a.token))).toEqual([404, 'not_found'])
})

test('the handshake completes when both signed the memo, and both people hear it', async () => {
  const t = setup()
  const { a, b, handshakeId, memo, roomId, waveId } = await handshake(t)
  const sealed = async (who: { token: string }) =>
    (await (await t.send('GET', `/rooms/${roomId}/waves`, undefined, who.token)).json()).waves.map(
      (wave: { waveId: string; sealed?: boolean }) => [wave.waveId, wave.sealed],
    )
  t.txs.set(SIG_A, { memo, signer: a.address })
  t.txs.set(SIG_B, { memo, signer: b.address })
  expect(await json(await confirm(t, handshakeId, a, SIG_A))).toEqual([200, { status: 'waiting' }])
  expect(await sealed(a)).toEqual([[waveId, undefined]])
  expect(await json(await confirm(t, handshakeId, b, SIG_B))).toEqual([200, { status: 'complete' }])
  // The wave lists say the two met, so the app labels them Met only now.
  expect(await sealed(a)).toEqual([[waveId, true]])
  expect(await sealed(b)).toEqual([[waveId, true]])
  expect(t.messages(a, 'handshake')).toEqual([
    { t: 'handshake', handshakeId, status: 'waiting' },
    { t: 'handshake', handshakeId, status: 'complete' },
  ])
  expect(t.messages(b, 'handshake')).toHaveLength(2)
  const reads = t.state.reads
  expect(await json(await confirm(t, handshakeId, a, SIG_A))).toEqual([200, { status: 'complete' }])
  expect(t.state.reads).toBe(reads)
})

test('a used signature gets 409 tx_used; a signature by the other person gets 400 wrong_signer', async () => {
  const t = setup()
  const { a, b, handshakeId, memo } = await handshake(t)
  t.txs.set(SIG_A, { memo, signer: a.address })
  expect((await confirm(t, handshakeId, a, SIG_A)).status).toBe(200)
  expect(await errorOf(await confirm(t, handshakeId, b, SIG_A))).toEqual([409, 'tx_used'])
  t.txs.set(SIG_B, { memo, signer: a.address })
  expect(await errorOf(await confirm(t, handshakeId, b, SIG_B))).toEqual([400, 'wrong_signer'])
  t.txs.set(SIG_C, { memo, signer: b.address })
  expect((await confirm(t, handshakeId, b, SIG_C)).status).toBe(200)
  const other = await handshake(t)
  expect(await errorOf(await confirm(t, other.handshakeId, other.a, SIG_A))).toEqual([409, 'tx_used'])
  expect(await errorOf(await confirm(t, other.handshakeId, other.a, SIG_C))).toEqual([409, 'tx_used'])
})

test('a confirm maps each failed check to its own error', async () => {
  const t = setup()
  const { a, handshakeId, memo } = await handshake(t)
  expect(await errorOf(await confirm(t, handshakeId, a, 'not a signature'))).toEqual([400, 'bad_request'])
  expect(await errorOf(await confirm(t, handshakeId, a, '2'.repeat(70)))).toEqual([400, 'bad_request'])
  expect(t.state.reads).toBe(0)
  expect(await errorOf(await confirm(t, handshakeId, a, SIG_A))).toEqual([404, 'tx_not_found'])
  t.txs.set(SIG_B, { memo, signer: a.address, failed: true })
  expect(await errorOf(await confirm(t, handshakeId, a, SIG_B))).toEqual([400, 'bad_request'])
  t.txs.set(SIG_A, { memo: 'lt1:other', signer: a.address })
  expect(await errorOf(await confirm(t, handshakeId, a, SIG_A))).toEqual([400, 'bad_request'])
  t.state.rpcDown = true
  expect(await errorOf(await confirm(t, handshakeId, a, SIG_A))).toEqual([502, 'upstream_error'])
  const stranger = await t.user()
  expect(await errorOf(await confirm(t, handshakeId, stranger, SIG_A))).toEqual([404, 'not_found'])
})

/**
 * Holds every devnet read behind a gate. The returned `release` waits until `reads` reads wait at the gate, runs
 * `meanwhile`, then lets them go.
 */
function hold(t: ReturnType<typeof setup>) {
  let open = () => {}
  t.state.gate = new Promise<void>((resolve) => (open = resolve))
  return async (reads: number, meanwhile = async () => {}) => {
    while (t.state.reads < reads) await Bun.sleep(1)
    await meanwhile()
    open()
  }
}

test('two confirms of one person at the same time count once', async () => {
  const t = setup()
  const { a, handshakeId, memo } = await handshake(t)
  t.txs.set(SIG_A, { memo, signer: a.address })
  t.txs.set(SIG_B, { memo, signer: a.address })
  const release = hold(t)
  const first = confirm(t, handshakeId, a, SIG_A)
  while (t.state.reads < 1) await Bun.sleep(1)
  const both = Promise.all([first, confirm(t, handshakeId, a, SIG_B)])
  await release(2)
  expect((await both).map((response) => response.status)).toEqual([200, 200])
  expect(t.messages(a, 'handshake')).toHaveLength(1)
  const [row] = await t.deps.db`select signature_a from handshakes where id = ${handshakeId}`
  expect(row).toEqual({ signature_a: SIG_A })
})

test('one transaction with two memos, sent to two handshakes at the same time, counts once', async () => {
  const t = setup()
  const [a, b, c] = await Promise.all([t.user(), t.user(), t.user()])
  const roomId = await t.room(a)
  for (const who of [a, b, c]) await t.join(roomId, who)
  const start = async (to: typeof b) => {
    const { waveId } = await (await t.wave(roomId, a, to)).json()
    await t.send('POST', `/waves/${waveId}/accept`, undefined, to.token)
    return (await (await t.send('POST', '/handshakes', { waveId }, a.token)).json()) as {
      handshakeId: string
      memo: string
    }
  }
  const [withB, withC] = [await start(b), await start(c)]
  t.txs.set(SIG_A, { memo: [withB.memo, withC.memo], signer: a.address })
  const release = hold(t)
  const first = confirm(t, withB.handshakeId, a, SIG_A)
  while (t.state.reads < 1) await Bun.sleep(1)
  const both = Promise.all([first, confirm(t, withC.handshakeId, a, SIG_A)])
  await release(2)
  expect(await Promise.all((await both).map(errorOf))).toEqual([
    [200, undefined],
    [409, 'tx_used'],
  ])
})

test('a block stops the confirm, also a block that comes during the devnet read', async () => {
  const t = setup()
  const { a, b, handshakeId, memo } = await handshake(t)
  t.txs.set(SIG_A, { memo, signer: a.address })
  t.txs.set(SIG_B, { memo, signer: b.address })
  const release = hold(t)
  const during = confirm(t, handshakeId, a, SIG_A)
  await release(1, () => block(t, b, a))
  expect(await errorOf(await during)).toEqual([404, 'not_found'])
  const reads = t.state.reads
  expect(await errorOf(await confirm(t, handshakeId, b, SIG_B))).toEqual([404, 'not_found'])
  expect(t.state.reads).toBe(reads)
  expect(t.messages(b, 'handshake')).toEqual([])
})

test('a block in the database stops a wave before the room hears of it, also to an auto-approve target', async () => {
  const t = setup()
  const a = await t.user({ verified: true })
  const auto = await t.user({ autoApprove: true })
  const roomId = await t.room(a)
  for (const who of [a, auto]) await t.join(roomId, who)
  await block(t, auto, a)
  expect(await errorOf(await t.wave(roomId, a, auto))).toEqual([404, 'not_found'])
  expect(t.messages(a, 'wave_accepted')).toEqual([])
})

test('the cap counts pending waves only, so a wave that is accepted at once still goes out', async () => {
  const t = setup()
  const a = await t.user({ verified: true })
  const roomId = await t.room(a)
  await t.join(roomId, a)
  const others = await Promise.all(Array.from({ length: 5 }, () => t.user()))
  const auto = await t.user({ autoApprove: true })
  for (const who of [...others, auto]) await t.join(roomId, who)
  for (const other of others) expect((await t.wave(roomId, a, other)).status).toBe(200)
  expect((await (await t.wave(roomId, a, auto)).json()).status).toBe('accepted')
})

test('a wave back to someone whose wave waits accepts that wave; after it, a wave either way gives the same wave', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  expect(await json(await t.wave(roomId, b, a))).toEqual([
    200,
    {
      waveId,
      status: 'accepted',
      contact: { address: a.address, skrName: null, meetPoint: 'by the stage', demo: false },
    },
  ])
  expect(t.messages(a, 'wave_accepted')).toEqual([
    {
      t: 'wave_accepted',
      waveId,
      contact: { address: b.address, skrName: null, meetPoint: 'at the bar', demo: false },
    },
  ])
  expect(t.messages(a, 'wave')).toEqual([])
  expect((await (await t.wave(roomId, a, b)).json()).waveId).toBe(waveId)
  expect((await (await t.wave(roomId, b, a)).json()).waveId).toBe(waveId)
  expect((await t.deps.db`select count(*)::int as n from waves`)[0]).toEqual({ n: 1 })
})

test('the target cannot accept while the sender is a Ghost or out of the room; a Ghost contact shows no meet point', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  const accept = async () => errorOf(await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token))
  await t.preset(a, 'ghost')
  expect(await accept()).toEqual([404, 'not_found'])
  await t.preset(a, 'social')
  t.deps.live.leave(roomId, a.id)
  expect(await accept()).toEqual([404, 'not_found'])
  await t.join(roomId, a, 'social', 'by the stage')
  expect(await accept()).toEqual([200, undefined])
  expect(t.messages(a, 'wave_accepted')).toHaveLength(1)
  const contactOfA = async () =>
    (await (await t.send('GET', `/rooms/${roomId}/waves`, undefined, b.token)).json()).waves[0].contact
  expect(await contactOfA()).toEqual({ address: a.address, skrName: null, meetPoint: 'by the stage', demo: false })
  await t.preset(a, 'ghost')
  expect(await contactOfA()).toEqual({ address: a.address, skrName: null, meetPoint: null, demo: false })
})

test('a member lists its open waves in the room, with the contact once accepted, and never sees a decline', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const c = await t.user()
  await t.join(roomId, c, 'social', 'near the door')
  const list = async (who: { token: string }) =>
    json(await t.send('GET', `/rooms/${roomId}/waves`, undefined, who.token))
  const ab = (await (await t.wave(roomId, a, b)).json()).waveId
  t.state.clock += 1_000
  const ca = (await (await t.wave(roomId, c, a)).json()).waveId
  expect(await list(a)).toEqual([
    200,
    {
      waves: [
        { waveId: ca, from: c.address, to: a.address, status: 'pending', contact: null },
        { waveId: ab, from: a.address, to: b.address, status: 'pending', contact: null },
      ],
    },
  ])
  await t.send('POST', `/waves/${ab}/decline`, undefined, b.token)
  await t.send('POST', `/waves/${ca}/accept`, undefined, a.token)
  const accepted = { waveId: ca, from: c.address, to: a.address, status: 'accepted' }
  expect(await list(a)).toEqual([
    200,
    {
      waves: [
        { ...accepted, contact: { address: c.address, skrName: null, meetPoint: 'near the door', demo: false } },
        { waveId: ab, from: a.address, to: b.address, status: 'pending', contact: null },
      ],
    },
  ])
  expect(await list(b)).toEqual([200, { waves: [] }])
  t.state.clock += 10 * MINUTE
  expect((await list(a))[1].waves.map(({ waveId }: { waveId: string }) => waveId)).toEqual([ca])
  expect(await list(c)).toEqual([
    200,
    {
      waves: [{ ...accepted, contact: { address: a.address, skrName: null, meetPoint: 'by the stage', demo: false } }],
    },
  ])
})

/**
 * Sends `requests` while a test transaction holds `for update` locks on the profile and wave rows with these IDs. A
 * write of a route on one of the rows (an insert waits on its foreign key check) waits in the database after the reads
 * of its request. The locks go after 200 ms. Without one `write` per route, every request reads before any request
 * writes; with it, the first write waits and the others wait in the queue of `write`.
 */
async function contended<T>(t: ReturnType<typeof setup>, ids: string[], requests: () => Promise<T>): Promise<T> {
  let end = () => {}
  const ended = new Promise<void>((resolve) => (end = resolve))
  let locked = () => {}
  const ready = new Promise<void>((resolve) => (locked = resolve))
  const holder = t.deps.db.begin(async (tx) => {
    await tx`select 1 from profiles where id = any(${tx.array(ids, 'text')}) for update`
    await tx`select 1 from waves where id = any(${tx.array(ids, 'text')}) for update`
    locked()
    await ended
  })
  await ready
  const result = requests()
  await Bun.sleep(200)
  end()
  await holder
  return result
}

test('a wave each way at the same time makes one open wave for the pair', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const answers = await contended(t, [a.id, b.id], () =>
    Promise.all([t.wave(roomId, a, b), t.wave(roomId, b, a)].map(async (p) => (await p).json())),
  )
  expect(answers[0].waveId).toBe(answers[1].waveId)
  expect(answers.map(({ status }) => status).sort()).toEqual(['accepted', 'pending'])
  const waves = await t.deps.db`select status from waves where room_id = ${roomId}`
  expect([...waves]).toEqual([{ status: 'accepted' }])
})

test('with 4 waves pending, two more at the same time: one goes out and the other gets 429', async () => {
  const t = setup()
  const a = await t.user()
  const roomId = await t.room(a)
  await t.join(roomId, a)
  const others = await Promise.all(Array.from({ length: 6 }, () => t.user()))
  for (const other of others) await t.join(roomId, other)
  for (const other of others.slice(0, 4)) expect((await t.wave(roomId, a, other)).status).toBe(200)
  const statuses = await contended(t, [a.id], () =>
    Promise.all(others.slice(4).map(async (other) => (await t.wave(roomId, a, other)).status)),
  )
  expect(statuses.sort()).toEqual([200, 429])
  const [{ n }] = await t.deps.db<{ n: number }[]>`select count(*)::int as n from waves where from_profile_id = ${a.id}`
  expect(n).toBe(5)
})

test('two accepts of one wave at the same time send one wave_accepted, and both get the contact', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  const accept = () => t.send('POST', `/waves/${waveId}/accept`, undefined, b.token)
  const contact = { address: a.address, skrName: null, meetPoint: 'by the stage', demo: false }
  const answers = await contended(t, [waveId], () => Promise.all([accept(), accept()].map(async (p) => json(await p))))
  expect(answers).toEqual([
    [200, { contact }],
    [200, { contact }],
  ])
  expect(t.messages(a, 'wave_accepted')).toHaveLength(1)
  expect(t.messages(b, 'wave_accepted')).toEqual([])
})

test('two handshake starts for one wave at the same time give one handshake', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token)
  const [first, second] = await contended(t, [a.id, b.id], () =>
    Promise.all([a, b].map(async (who) => json(await t.send('POST', '/handshakes', { waveId }, who.token)))),
  )
  expect(first![0]).toBe(200)
  expect(second).toEqual(first)
  const [{ n }] = await t.deps.db<{ n: number }[]>`select count(*)::int as n from handshakes`
  expect(n).toBe(1)
})

test('both sides confirm at the same time: the handshake ends complete and each quest credit is written once', async () => {
  const t = setup()
  const { a, b, handshakeId, memo } = await handshake(t)
  t.txs.set(SIG_A, { memo, signer: a.address })
  t.txs.set(SIG_B, { memo, signer: b.address })
  const release = hold(t)
  const both = Promise.all([confirm(t, handshakeId, a, SIG_A), confirm(t, handshakeId, b, SIG_B)])
  await release(2)
  const statuses = await Promise.all((await both).map(async (response) => (await response.json()).status))
  expect(statuses.sort()).toEqual(['complete', 'waiting'])
  const [row] = await t.deps.db`select status from handshakes where id = ${handshakeId}`
  expect(row).toEqual({ status: 'complete' })
  const credits = await t.deps.db<{ profile_id: string; quest_id: string }[]>`
    select profile_id, quest_id from quest_credits order by profile_id`
  expect([...credits]).toEqual(
    [a.id, b.id].sort().map((profileId) => ({ profile_id: profileId, quest_id: 'five-hands' })),
  )
  expect(t.messages(a, 'quest')).toHaveLength(1)
  expect(t.messages(b, 'quest')).toHaveLength(1)
})

test('the demo accept timer and an accept at the same time send one wave_accepted', async () => {
  const t = setup()
  t.deps.env.demoCrew = true
  const a = await t.user()
  const demo = await t.user({ demo: true })
  const roomId = await t.room(a)
  await t.join(roomId, a, 'social', 'by the stage')
  await t.join(roomId, demo)
  const { waveId } = await (await t.wave(roomId, a, demo)).json()
  expect(t.timers.map(({ ms }) => ms)).toEqual([2_000])
  const [, accepted] = await contended(t, [waveId], () =>
    Promise.all([t.timers[0]!.run(), t.send('POST', `/waves/${waveId}/accept`, undefined, demo.token)]),
  )
  expect(accepted.status).toBe(200)
  expect(t.messages(a, 'wave_accepted')).toEqual([
    {
      t: 'wave_accepted',
      waveId,
      contact: { address: demo.address, skrName: null, meetPoint: null, demo: true },
    },
  ])
})

test('a pending wave pushes the target once with the sender and the room; a repeat, a block and a Ghost push nothing', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const skr = await t.user({ skrName: 'kai.skr' })
  await t.join(roomId, skr)
  await t.wave(roomId, a, b)
  await t.wave(roomId, a, b)
  expect(t.pushes).toEqual([{ kind: 'wave', to: b.id, from: { address: a.address, skrName: null }, roomId }])
  await t.wave(roomId, skr, a)
  expect(t.pushes[1]).toEqual({ kind: 'wave', to: a.id, from: { address: skr.address, skrName: 'kai.skr' }, roomId })
  const blocked = await t.user()
  await t.join(roomId, blocked)
  await block(t, blocked, a)
  await t.deps.write((tx) => t.deps.live.refresh(tx, blocked.id))
  const ghost = await t.user()
  await t.join(roomId, ghost, 'ghost')
  await t.wave(roomId, a, blocked)
  await t.wave(roomId, ghost, b)
  expect(t.pushes).toHaveLength(2)
})

test('an accept pushes the wave sender once; an auto-approve pushes the target as approved, not accepted', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  t.pushes.length = 0
  await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token)
  await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token)
  expect(t.pushes).toEqual([{ kind: 'wave_accepted', to: a.id, from: { address: b.address, skrName: null }, roomId }])
  const c = await t.user({ autoApprove: true })
  await t.join(roomId, c)
  t.pushes.length = 0
  const v = await t.user({ verified: true })
  await t.join(roomId, v)
  t.pushes.length = 0
  expect((await (await t.wave(roomId, v, c)).json()).status).toBe('accepted')
  expect(t.pushes).toEqual([{ kind: 'wave_approved', to: c.id, from: { address: v.address, skrName: null }, roomId }])
})

test('a wave back pushes the first sender as accepted; a blocked accept pushes nothing', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  await t.wave(roomId, a, b)
  t.pushes.length = 0
  await t.wave(roomId, b, a)
  expect(t.pushes).toEqual([{ kind: 'wave_accepted', to: a.id, from: { address: b.address, skrName: null }, roomId }])
  const c = await t.user()
  await t.join(roomId, c)
  const { waveId } = await (await t.wave(roomId, a, c)).json()
  await block(t, c, a)
  t.pushes.length = 0
  expect((await t.send('POST', `/waves/${waveId}/accept`, undefined, c.token)).status).toBe(404)
  expect(t.pushes).toEqual([])
})

test('the demo accept pushes the real sender from the demo person', async () => {
  const t = setup()
  t.deps.env.demoCrew = true
  const a = await t.user()
  const demo = await t.user({ demo: true, skrName: 'demo.skr' })
  const roomId = await t.room(a)
  await t.join(roomId, a, 'social', 'by the stage')
  await t.join(roomId, demo)
  await t.wave(roomId, a, demo)
  await t.timers[0]!.run()
  expect(t.pushes.at(-1)).toEqual({
    kind: 'wave_accepted',
    to: a.id,
    from: { address: demo.address, skrName: 'demo.skr' },
    roomId,
  })
})

test('a completed handshake pushes the other side, not the confirmer; a waiting one and a block push nothing', async () => {
  const t = setup()
  const { a, b, handshakeId, memo, roomId } = await handshake(t)
  t.txs.set(SIG_A, { memo, signer: a.address })
  t.txs.set(SIG_B, { memo, signer: b.address })
  t.pushes.length = 0
  await confirm(t, handshakeId, a, SIG_A)
  expect(t.pushes).toEqual([])
  await confirm(t, handshakeId, b, SIG_B)
  await confirm(t, handshakeId, b, SIG_B)
  expect(t.pushes).toEqual([{ kind: 'handshake', to: a.id, from: { address: b.address, skrName: null }, roomId }])
})

test('a confirm across a block pushes nothing', async () => {
  const t = setup()
  const { a, b, handshakeId, memo } = await handshake(t)
  t.txs.set(SIG_A, { memo, signer: a.address })
  t.txs.set(SIG_B, { memo, signer: b.address })
  await confirm(t, handshakeId, a, SIG_A)
  await block(t, a, b)
  t.pushes.length = 0
  expect((await confirm(t, handshakeId, b, SIG_B)).status).toBe(404)
  expect(t.pushes).toEqual([])
})
