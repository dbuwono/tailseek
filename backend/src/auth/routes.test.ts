import { getAddressDecoder } from '@solana/kit'
import { createSignInMessage } from '@solana/wallet-standard-util'
import { PRESET_TOGGLES, type SignInInput } from '@tailseek/sdk'
import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'

import { createApp } from '../app'
import type { Identity } from '../chain'
import { holding } from '../rooms/test-members'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-08T00:00:00Z')
const NO_IDENTITY: Identity = { sgtMint: null, skrName: null }
const FAILED_READ: Identity = { sgtMint: undefined, skrName: undefined }
const SGT_MINT = 'GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4'
const TOKEN = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const DAY = 24 * 3_600_000

type Wallet = Awaited<ReturnType<typeof makeWallet>>

/** A real Ed25519 key. `sign` signs the SIWS text of an input, as a wallet does. */
async function makeWallet() {
  const keys = (await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])) as CryptoKeyPair
  const address: string = getAddressDecoder().decode(
    new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)),
  )
  const sign = async (input: SignInInput) => {
    const message = new Uint8Array(createSignInMessage(input))
    const signature = new Uint8Array(await crypto.subtle.sign('Ed25519', keys.privateKey, message))
    return { signature: [...signature], signedMessage: [...message] }
  }
  return { address, sign }
}

/** A fresh app on the emptied test database, a clock the test moves, and a stub chain. */
function setup() {
  const state = { clock: START, chainFails: false, identities: new Map<string, Identity>() }
  const chain = {
    readIdentity: async (address: string) =>
      state.chainFails ? FAILED_READ : (state.identities.get(address) ?? NO_IDENTITY),
  }
  const deps = makeDeps({ now: () => state.clock, chain })
  const app = createApp(deps)
  const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.1.1.1', ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
  const nonce = async (wallet: Wallet): Promise<SignInInput> =>
    (await (await send('POST', '/auth/nonce', { address: wallet.address })).json()).signInInput
  const verify = async (signInInput: SignInInput, signInOutput: unknown) =>
    send('POST', '/auth/verify', { signInInput, signInOutput })
  const signIn = async (wallet: Wallet) => {
    const input = await nonce(wallet)
    const response = await verify(input, await wallet.sign(input))
    expect(response.status).toBe(200)
    return (await response.json()) as { token: string; profile: Record<string, unknown> }
  }
  const me = (token: string) => send('GET', '/me', undefined, { authorization: `Bearer ${token}` })
  return {
    state,
    db: deps.db,
    tasks: deps.tasks,
    metrics: deps.metrics,
    live: deps.live,
    send,
    nonce,
    verify,
    signIn,
    me,
  }
}

const errorOf = async (response: Response) => [response.status, (await response.json()).error]

test('verify with a valid signature returns a token and the profile, and starts the wallet scan', async () => {
  const t = setup()
  const wallet = await makeWallet()
  t.state.identities.set(wallet.address, { sgtMint: SGT_MINT, skrName: 'fox.skr' })
  const input = await t.nonce(wallet)
  expect(input).toMatchObject({
    domain: 'api.tailseek.test',
    address: wallet.address,
    statement: 'Sign in to Tailseek',
    uri: 'https://api.tailseek.test',
    version: '1',
    issuedAt: '2026-12-08T00:00:00.000Z',
    expirationTime: '2026-12-08T00:05:00.000Z',
  })
  expect(input.nonce).toMatch(/^[0-9a-f]{32}$/)
  const response = await t.verify(input, await wallet.sign(input))
  expect(response.status).toBe(200)
  const body = await response.json()
  expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(body.profile).toMatchObject({ address: wallet.address, verified: true, skrName: 'fox.skr', preset: 'ghost' })
  for (let i = 0; i < 100 && (await t.metrics.read(wallet.address)).status === 'pending'; i++) await Bun.sleep(2)
  const me = await t.me(body.token)
  expect(me.status).toBe(200)
  expect(await me.json()).toMatchObject({
    profile: { address: wallet.address, verified: true },
    metricsStatus: 'partial',
  })
})

test('one IP makes at most 120 new profiles an hour; a known wallet and another IP still sign in', async () => {
  const t = setup()
  const fromIp = async (wallet: Wallet, ip: string) => {
    const input = (
      await (await t.send('POST', '/auth/nonce', { address: wallet.address }, { 'x-forwarded-for': ip })).json()
    ).signInInput as SignInInput
    return t.send(
      'POST',
      '/auth/verify',
      { signInInput: input, signInOutput: await wallet.sign(input) },
      {
        'x-forwarded-for': ip,
      },
    )
  }
  const first = await makeWallet()
  expect((await fromIp(first, '8.8.8.8')).status).toBe(200)
  for (let i = 1; i < 120; i++) {
    // a sign-in is two requests, so a minute per 50 stays under the per-minute request limit
    if (i % 50 === 0) t.state.clock += 60_000
    expect((await fromIp(await makeWallet(), '8.8.8.8')).status).toBe(200)
  }
  expect(await errorOf(await fromIp(await makeWallet(), '8.8.8.8'))).toEqual([429, 'rate_limited'])
  expect((await fromIp(first, '8.8.8.8')).status).toBe(200)
  expect((await fromIp(await makeWallet(), '8.8.4.4')).status).toBe(200)
  t.state.clock += 3_600_000
  expect((await fromIp(await makeWallet(), '8.8.8.8')).status).toBe(200)
})

test('DELETE /auth/session ends the session at once; without a token it is a no-op', async () => {
  const t = setup()
  const { token } = await t.signIn(await makeWallet())
  expect((await t.send('DELETE', '/auth/session', undefined, { authorization: `Bearer ${token}` })).status).toBe(204)
  expect(await errorOf(await t.me(token))).toEqual([401, 'unauthorized'])
  expect((await t.send('DELETE', '/auth/session')).status).toBe(204)
})

test('the database keeps only the SHA-256 of the session token', async () => {
  const t = setup()
  const { token } = await t.signIn(await makeWallet())
  const rows = await t.db<{ token_hash: string }[]>`select token_hash from sessions`
  expect([...rows]).toEqual([{ token_hash: createHash('sha256').update(token).digest('hex') }])
})

test('a used nonce gets 401 nonce_used', async () => {
  const t = setup()
  const wallet = await makeWallet()
  const input = await t.nonce(wallet)
  const output = await wallet.sign(input)
  expect((await t.verify(input, output)).status).toBe(200)
  expect(await errorOf(await t.verify(input, output))).toEqual([401, 'nonce_used'])
})

test('a nonce is good for exactly 5 minutes', async () => {
  const t = setup()
  const wallet = await makeWallet()
  const input = await t.nonce(wallet)
  t.state.clock += 300_000
  expect((await t.verify(input, await wallet.sign(input))).status).toBe(200)
})

test('a nonce older than 5 minutes gets 401 nonce_expired, even after other users sign in', async () => {
  const t = setup()
  const wallet = await makeWallet()
  const input = await t.nonce(wallet)
  t.state.clock += 300_001
  await t.signIn(await makeWallet())
  expect(await errorOf(await t.verify(input, await wallet.sign(input)))).toEqual([401, 'nonce_expired'])
})

test('a signature from another key for the same address gets 401 bad_signature', async () => {
  const t = setup()
  const owner = await makeWallet()
  const attacker = await makeWallet()
  const input = await t.nonce(owner)
  expect(await errorOf(await t.verify(input, await attacker.sign(input)))).toEqual([401, 'bad_signature'])
})

test('a signed payload that differs from the stored copy gets 401 bad_signature', async () => {
  const t = setup()
  const wallet = await makeWallet()
  const stored = await t.nonce(wallet)
  const changed = { ...stored, uri: 'https://evil.example', domain: 'evil.example' }
  expect(await errorOf(await t.verify(changed, await wallet.sign(changed)))).toEqual([401, 'bad_signature'])
})

test('random signature or message bytes get 401 bad_signature, not 500', async () => {
  const t = setup()
  const wallet = await makeWallet()
  for (const output of [
    { signature: Array(64).fill(255), signedMessage: [1, 2, 3] },
    { signature: Array(64).fill(0), signedMessage: Array(200).fill(0xc3) },
  ]) {
    const input = await t.nonce(wallet)
    expect(await errorOf(await t.verify(input, output))).toEqual([401, 'bad_signature'])
  }
})

test('a 63-byte signature gets 400 bad_request and does not use the nonce', async () => {
  const t = setup()
  const wallet = await makeWallet()
  const input = await t.nonce(wallet)
  const output = await wallet.sign(input)
  const short = await t.verify(input, { ...output, signature: output.signature.slice(1) })
  expect(await errorOf(short)).toEqual([400, 'bad_request'])
  expect((await t.verify(input, output)).status).toBe(200)
})

test('the SGT mint moves: profile A loses verified when profile B signs in with the same mint', async () => {
  const t = setup()
  const a = await makeWallet()
  const b = await makeWallet()
  t.state.identities.set(a.address, { sgtMint: SGT_MINT, skrName: null })
  const sessionA = await t.signIn(a)
  expect(sessionA.profile.verified).toBe(true)
  t.state.identities.set(b.address, { sgtMint: SGT_MINT, skrName: null })
  expect((await t.signIn(b)).profile.verified).toBe(true)
  expect((await (await t.me(sessionA.token)).json()).profile.verified).toBe(false)
})

test('a sign-in that takes the Genesis Token away updates the room of the old holder at once', async () => {
  const t = setup()
  const a = await makeWallet()
  const b = await makeWallet()
  const open = await makeWallet()
  t.state.identities.set(a.address, { sgtMint: SGT_MINT, skrName: null })
  const sessionA = await t.signIn(a)
  const sessionOpen = await t.signIn(open)
  const auth = (token: string) => ({ authorization: `Bearer ${token}` })
  const center = { lat: -6.2, lng: 106.8166 }
  const created = await t.send(
    'POST',
    '/rooms',
    { name: 'r', ...center, radiusM: 50, isPublic: false },
    auth(sessionOpen.token),
  )
  const { roomId } = await created.json()
  const fix = { ...center, accuracyM: 5, mocked: false }
  await t.send('POST', `/rooms/${roomId}/join`, { ...fix, preset: 'open', meetPoint: 'stage' }, auth(sessionOpen.token))
  await t.send('POST', `/rooms/${roomId}/join`, { ...fix, preset: 'social' }, auth(sessionA.token))
  const openSeenByA = async () =>
    (await t.send('GET', `/rooms/${roomId}/members/${open.address}`, undefined, auth(sessionA.token))).json()
  expect(await openSeenByA()).toMatchObject({ meetPoint: 'stage' })
  t.state.identities.set(b.address, { sgtMint: SGT_MINT, skrName: null })
  await t.signIn(b)
  expect(await openSeenByA()).not.toHaveProperty('meetPoint')
})

test('a sign-in gives the room the metrics of the new build', async () => {
  const t = setup()
  const host = await makeWallet()
  const member = await makeWallet()
  const sessionHost = await t.signIn(host)
  const sessionMember = await t.signIn(member)
  const auth = (token: string) => ({ authorization: `Bearer ${token}` })
  const center = { lat: -6.2, lng: 106.8166 }
  const room = { name: 'r', ...center, radiusM: 50, isPublic: false }
  const { roomId } = await (await t.send('POST', '/rooms', room, auth(sessionHost.token))).json()
  const fix = { ...center, accuracyM: 5, mocked: false, preset: 'social' }
  await t.send('POST', `/rooms/${roomId}/join`, fix, auth(sessionHost.token))
  await t.send('POST', `/rooms/${roomId}/join`, fix, auth(sessionMember.token))
  await t.tasks.settle()
  const [{ id }] = await t.db<{ id: string }[]>`select id from profiles where address = ${member.address}`
  t.live.setMetrics(id, { holdings: [holding(TOKEN)], dna: [], valueUsd: 0, unrealizedPnlUsd: 0 })
  const tokens = async (): Promise<string[]> => {
    const path = `/rooms/${roomId}/members/${member.address}`
    const seen = await (await t.send('GET', path, undefined, auth(sessionHost.token))).json()
    return seen.holdings.map((row: { token: string }) => row.token)
  }
  expect(await tokens()).toEqual([TOKEN])
  await t.signIn(member)
  for (let i = 0; i < 100 && (await tokens()).length > 0; i++) await Bun.sleep(2)
  expect(await tokens()).toEqual([])
})

test('a successful read with no Genesis Token removes the badge', async () => {
  const t = setup()
  const wallet = await makeWallet()
  t.state.identities.set(wallet.address, { sgtMint: SGT_MINT, skrName: 'fox.skr' })
  await t.signIn(wallet)
  t.state.identities.set(wallet.address, NO_IDENTITY)
  expect((await t.signIn(wallet)).profile).toMatchObject({ verified: false, skrName: null })
})

test('a failed chain read still signs in and keeps the stored state', async () => {
  const t = setup()
  const wallet = await makeWallet()
  t.state.identities.set(wallet.address, { sgtMint: SGT_MINT, skrName: 'fox.skr' })
  await t.signIn(wallet)
  t.state.chainFails = true
  expect((await t.signIn(wallet)).profile).toMatchObject({ verified: true, skrName: 'fox.skr' })
})

test('a session older than 24 hours gets 401 session_expired, even after other users sign in', async () => {
  const t = setup()
  const { token } = await t.signIn(await makeWallet())
  t.state.clock += DAY + 1
  await t.signIn(await makeWallet())
  expect(await errorOf(await t.me(token))).toEqual([401, 'session_expired'])
})

test('a missing, malformed or unknown bearer token gets 401 unauthorized', async () => {
  const t = setup()
  for (const authorization of [undefined, 'Basic abc', 'Bearer ', 'Bearer not-a-session']) {
    const headers: Record<string, string> = authorization ? { authorization } : {}
    expect(await errorOf(await t.send('GET', '/me', undefined, headers))).toEqual([401, 'unauthorized'])
  }
})

test('an invalid address or body gets 400 bad_request', async () => {
  const t = setup()
  for (const body of [{ address: 'not-an-address' }, {}, '{"address":', '[]'])
    expect(await errorOf(await t.send('POST', '/auth/nonce', body))).toEqual([400, 'bad_request'])
  expect(await errorOf(await t.send('POST', '/auth/verify', '{'))).toEqual([400, 'bad_request'])
})

test('PUT /me/privacy stores hiddenTokens; a missing toggle takes the PRESET_TOGGLES value', async () => {
  const t = setup()
  const { token } = await t.signIn(await makeWallet())
  const auth = { authorization: `Bearer ${token}` }
  const update = { preset: 'social', toggles: { tier: false }, autoApprove: true, hiddenTokens: [TOKEN, TOKEN] }
  const response = await t.send('PUT', '/me/privacy', update, auth)
  expect(response.status).toBe(200)
  const expected = {
    preset: 'social',
    toggles: { ...PRESET_TOGGLES.social, tier: false },
    autoApprove: true,
    hiddenTokens: [TOKEN],
  }
  expect((await response.json()).profile).toMatchObject(expected)
  expect((await (await t.me(token)).json()).profile).toMatchObject(expected)
})

test('PUT /me/privacy with an unknown preset, toggle or token gets 400 bad_request', async () => {
  const t = setup()
  const { token } = await t.signIn(await makeWallet())
  const auth = { authorization: `Bearer ${token}` }
  const valid = { preset: 'open', toggles: {}, autoApprove: false, hiddenTokens: [] }
  for (const body of [
    { ...valid, preset: 'loud' },
    { ...valid, preset: 'constructor' },
    { ...valid, preset: '__proto__' },
    { ...valid, toggles: { balance: true } },
    { ...valid, toggles: { tier: 'yes' } },
    { ...valid, toggles: [] },
    { ...valid, hiddenTokens: ['nope'] },
    { ...valid, hiddenTokens: Array(201).fill(TOKEN) },
    { ...valid, autoApprove: 'yes' },
  ])
    expect(await errorOf(await t.send('PUT', '/me/privacy', body, auth))).toEqual([400, 'bad_request'])
  expect((await (await t.me(token)).json()).profile.preset).toBe('ghost')
})

test('/me reads the chain again after an hour, so a failed read at sign-in heals without a new sign-in', async () => {
  const t = setup()
  const wallet = await makeWallet()
  t.state.chainFails = true
  const { token, profile } = await t.signIn(wallet)
  expect(profile.verified).toBe(false)
  t.state.chainFails = false
  t.state.identities.set(wallet.address, { sgtMint: SGT_MINT, skrName: 'fox.skr' })

  t.state.clock += 30 * 60_000
  expect((await (await t.me(token)).json()).profile.verified).toBe(false)

  t.state.clock += 31 * 60_000
  expect((await (await t.me(token)).json()).profile).toMatchObject({ verified: true, skrName: 'fox.skr' })
})
