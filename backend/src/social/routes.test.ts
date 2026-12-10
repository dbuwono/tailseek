import { getAddressDecoder } from '@solana/kit'
import type { WsServerMessage } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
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
 * every socket message by profile.
 */
function setup() {
  const state = { clock: START, rpcDown: false, reads: 0, gate: null as Promise<void> | null }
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
  const deps = makeDeps({ now: () => state.clock, memos })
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
  const user = ({ verified = false, autoApprove = false, skrName = null as string | null } = {}) => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    deps.db.run(
      'insert into profiles (id, address, sgt_mint, skr_name, auto_approve, created_at) values (?, ?, ?, ?, ?, ?)',
      [id, address, verified ? `mint-${id}` : null, skrName, autoApprove ? 1 : 0, 'now'],
    )
    return { id, address, token: createSession(deps.db, id, state.clock) }
  }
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
  return { state, deps, txs, send, user, room, join, wave, messages }
}

const json = async (response: Response) => [response.status, await response.json()]
const errorOf = async (response: Response) => [response.status, (await response.json()).error]

/** A room with two Social members, `a` and `b`, both joined. */
async function pair(t: ReturnType<typeof setup>, b: Parameters<ReturnType<typeof setup>['user']>[0] = {}) {
  const a = t.user()
  const other = t.user(b)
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
  const a = t.user()
  const roomId = await t.room(a)
  await t.join(roomId, a)
  const others = Array.from({ length: 7 }, () => t.user())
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
  const ghost = t.user()
  await t.join(roomId, ghost, 'ghost')
  const blocked = t.user()
  await t.join(roomId, blocked)
  t.deps.db.run('insert into blocks (blocker_profile_id, blocked_address, created_at) values (?, ?, ?)', [
    blocked.id,
    a.address,
    'now',
  ])
  t.deps.live.refresh(blocked.id)
  const outsider = t.user()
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
  const ghost = t.user()
  await t.join(roomId, ghost, 'ghost')
  expect(await errorOf(await t.wave(roomId, ghost, b))).toEqual([403, 'forbidden'])
  expect(t.messages(b, 'wave')).toEqual([])
})

test('auto-approve only when the target turned it on and the requester is verified', async () => {
  const t = setup()
  const a = t.user({ verified: true, skrName: 'alice.skr' })
  const plain = t.user()
  const auto = t.user({ autoApprove: true, skrName: 'bob.skr' })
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
  t.deps.db.run('insert into blocks (blocker_profile_id, blocked_address, created_at) values (?, ?, ?)', [
    a.id,
    b.address,
    'now',
  ])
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
  const stranger = t.user()
  expect(await errorOf(await t.send('POST', '/handshakes', { waveId }, stranger.token))).toEqual([404, 'not_found'])
  const c = t.user()
  await t.join(roomId, c)
  const pending = (await (await t.wave(roomId, c, a)).json()).waveId
  expect(await errorOf(await t.send('POST', '/handshakes', { waveId: pending }, a.token))).toEqual([404, 'not_found'])
  const row = t.deps.db.query('select salt from handshakes where id = ?').get(handshakeId) as { salt: string }
  expect(row.salt).toMatch(/^[0-9a-f]{32}$/)
  expect(memo).toBe(handshakeMemo(roomId, a.address, b.address, row.salt))
})

test('people who blocked each other after the accept cannot start a handshake', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token)
  t.deps.db.run('insert into blocks (blocker_profile_id, blocked_address, created_at) values (?, ?, ?)', [
    b.id,
    a.address,
    'now',
  ])
  expect(await errorOf(await t.send('POST', '/handshakes', { waveId }, a.token))).toEqual([404, 'not_found'])
})

test('the handshake completes when both signed the memo, and both people hear it', async () => {
  const t = setup()
  const { a, b, handshakeId, memo } = await handshake(t)
  t.txs.set(SIG_A, { memo, signer: a.address })
  t.txs.set(SIG_B, { memo, signer: b.address })
  expect(await json(await confirm(t, handshakeId, a, SIG_A))).toEqual([200, { status: 'waiting' }])
  expect(await json(await confirm(t, handshakeId, b, SIG_B))).toEqual([200, { status: 'complete' }])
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
  const stranger = t.user()
  expect(await errorOf(await confirm(t, handshakeId, stranger, SIG_A))).toEqual([404, 'not_found'])
})

/**
 * Holds every devnet read behind a gate. The returned `release` waits until `reads` reads wait at the gate, runs
 * `meanwhile`, then lets them go.
 */
function hold(t: ReturnType<typeof setup>) {
  let open = () => {}
  t.state.gate = new Promise<void>((resolve) => (open = resolve))
  return async (reads: number, meanwhile = () => {}) => {
    while (t.state.reads < reads) await Bun.sleep(1)
    meanwhile()
    open()
  }
}

test('two confirms of one person at the same time count once', async () => {
  const t = setup()
  const { a, handshakeId, memo } = await handshake(t)
  t.txs.set(SIG_A, { memo, signer: a.address })
  t.txs.set(SIG_B, { memo, signer: a.address })
  const release = hold(t)
  const both = Promise.all([confirm(t, handshakeId, a, SIG_A), confirm(t, handshakeId, a, SIG_B)])
  await release(2)
  expect((await both).map((response) => response.status)).toEqual([200, 200])
  expect(t.messages(a, 'handshake')).toHaveLength(1)
  const row = t.deps.db.query('select signature_a from handshakes where id = ?').get(handshakeId)
  expect(row).toEqual({ signature_a: SIG_A })
})

test('one transaction with two memos, sent to two handshakes at the same time, counts once', async () => {
  const t = setup()
  const [a, b, c] = [t.user(), t.user(), t.user()]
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
  const both = Promise.all([confirm(t, withB.handshakeId, a, SIG_A), confirm(t, withC.handshakeId, a, SIG_A)])
  await release(2)
  expect(await Promise.all((await both).map(errorOf))).toEqual([
    [200, undefined],
    [409, 'tx_used'],
  ])
})

const block = (t: ReturnType<typeof setup>, who: { id: string }, whom: { address: string }) =>
  t.deps.db.run('insert into blocks (blocker_profile_id, blocked_address, created_at) values (?, ?, ?)', [
    who.id,
    whom.address,
    'now',
  ])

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
  const a = t.user({ verified: true })
  const auto = t.user({ autoApprove: true })
  const roomId = await t.room(a)
  for (const who of [a, auto]) await t.join(roomId, who)
  block(t, auto, a)
  expect(await errorOf(await t.wave(roomId, a, auto))).toEqual([404, 'not_found'])
  expect(t.messages(a, 'wave_accepted')).toEqual([])
})

test('the cap counts pending waves only, so a wave that is accepted at once still goes out', async () => {
  const t = setup()
  const a = t.user({ verified: true })
  const roomId = await t.room(a)
  await t.join(roomId, a)
  const others = Array.from({ length: 5 }, () => t.user())
  const auto = t.user({ autoApprove: true })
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
  expect(t.deps.db.query('select count(*) as n from waves').get()).toEqual({ n: 1 })
})

test('the target cannot accept while the sender is a Ghost or out of the room; a Ghost contact shows no meet point', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const { waveId } = await (await t.wave(roomId, a, b)).json()
  const accept = async () => errorOf(await t.send('POST', `/waves/${waveId}/accept`, undefined, b.token))
  t.deps.db.run("update profiles set preset = 'ghost' where id = ?", [a.id])
  t.deps.live.refresh(a.id)
  expect(await accept()).toEqual([404, 'not_found'])
  t.deps.db.run("update profiles set preset = 'social' where id = ?", [a.id])
  t.deps.live.refresh(a.id)
  t.deps.live.leave(roomId, a.id)
  expect(await accept()).toEqual([404, 'not_found'])
  await t.join(roomId, a, 'social', 'by the stage')
  expect(await accept()).toEqual([200, undefined])
  expect(t.messages(a, 'wave_accepted')).toHaveLength(1)
  const contactOfA = async () =>
    (await (await t.send('GET', `/rooms/${roomId}/waves`, undefined, b.token)).json()).waves[0].contact
  expect(await contactOfA()).toEqual({ address: a.address, skrName: null, meetPoint: 'by the stage', demo: false })
  t.deps.db.run("update profiles set preset = 'ghost' where id = ?", [a.id])
  t.deps.live.refresh(a.id)
  expect(await contactOfA()).toEqual({ address: a.address, skrName: null, meetPoint: null, demo: false })
})

test('a member lists its open waves in the room, with the contact once accepted, and never sees a decline', async () => {
  const t = setup()
  const { a, b, roomId } = await pair(t)
  const c = t.user()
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
