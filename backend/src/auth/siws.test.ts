import { getAddressDecoder } from '@solana/kit'
import { createSignInMessageText } from '@solana/wallet-standard-util'
import type { SignInInput } from '@tailseek/sdk'
import { afterEach, beforeEach, expect, spyOn, test, type Mock } from 'bun:test'

import { verifySiws } from './siws'

const NOW = Date.parse('2026-12-14T13:48:50.000Z')
let warn: Mock<typeof console.warn>
beforeEach(() => {
  warn = spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => warn.mockRestore())

type Fields = Parameters<typeof createSignInMessageText>[0]

async function makeWallet() {
  const keys = (await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])) as CryptoKeyPair
  const address = getAddressDecoder().decode(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)))
  const sign = async (fields: Fields | string) => {
    const message = new TextEncoder().encode(typeof fields === 'string' ? fields : createSignInMessageText(fields))
    const signature = new Uint8Array(await crypto.subtle.sign('Ed25519', keys.privateKey, message))
    return { signature: [...signature], signedMessage: [...message] }
  }
  return { address, sign }
}

/** Mirror the production challenge, millisecond timestamps included. */
const challenge = (address: string): SignInInput => ({
  domain: 'tailseek.xyz',
  address,
  statement: 'Sign in to Tailseek',
  uri: 'https://tailseek.xyz',
  version: '1',
  nonce: '0123456789abcdef0123456789abcdef',
  issuedAt: '2026-12-14T13:48:44.619Z',
  expirationTime: '2026-12-14T13:53:44.619Z',
})

async function signedBy() {
  const wallet = await makeWallet()
  const input = challenge(wallet.address)
  return { wallet, input, verify: async (fields: Fields | string) => verifySiws(input, await wallet.sign(fields), NOW) }
}

test('accepts the exact SIWS message without a warning', async () => {
  const { input, verify } = await signedBy()
  expect(await verify(input)).toBe(true)
  expect(warn).not.toHaveBeenCalled()
})

test('accepts a message with an added Chain ID line', async () => {
  const { input, verify } = await signedBy()
  expect(await verify({ ...input, chainId: 'mainnet' })).toBe(true)
})

test('accepts times without milliseconds', async () => {
  const { input, verify } = await signedBy()
  expect(await verify({ ...input, issuedAt: '2026-12-14T13:48:44Z', expirationTime: '2026-12-14T13:53:44Z' })).toBe(
    true,
  )
})

test('accepts the message with the signature appended', async () => {
  const { wallet, input } = await signedBy()
  const output = await wallet.sign(input)
  const appended = { ...output, signedMessage: [...output.signedMessage, ...output.signature] }
  expect(await verifySiws(input, appended, NOW)).toBe(true)
  expect(warn).toHaveBeenCalledWith('siws exact check failed, accepted: differed=none signatureStripped=true')
})

test('the warning names the fields that differed or the reason, never a value', async () => {
  const { input, verify } = await signedBy()
  await verify({ ...input, chainId: 'mainnet', issuedAt: '2026-12-14T13:48:44Z' })
  await verify({ ...input, nonce: 'f'.repeat(32) })
  await verify('not a sign-in message')
  expect(warn.mock.calls).toEqual([
    ['siws exact check failed, accepted: differed=chainId,issuedAt signatureStripped=false'],
    ['siws exact check failed, rejected: nonce'],
    ['siws exact check failed, rejected: unparsable'],
  ])
})

test('rejects a wrong nonce', async () => {
  const { input, verify } = await signedBy()
  expect(await verify({ ...input, nonce: 'f'.repeat(32) })).toBe(false)
})

test('rejects a wrong domain', async () => {
  const { input, verify } = await signedBy()
  expect(await verify({ ...input, domain: 'evil.example' })).toBe(false)
})

test('rejects a signature by another key', async () => {
  const { input } = await signedBy()
  const attacker = await makeWallet()
  expect(await verifySiws(input, await attacker.sign(input), NOW)).toBe(false)
  expect(warn).toHaveBeenCalledWith('siws exact check failed, rejected: bad_signature_bytes')
})

test('rejects a tampered message', async () => {
  const { wallet, input } = await signedBy()
  const output = await wallet.sign({ ...input, chainId: 'mainnet' })
  const tampered = new TextEncoder().encode(createSignInMessageText({ ...input, chainId: 'devnet' }))
  expect(await verifySiws(input, { ...output, signedMessage: [...tampered] }, NOW)).toBe(false)
})

test('rejects an unparsable message', async () => {
  const { verify } = await signedBy()
  expect(await verify('not a sign-in message')).toBe(false)
})

test('rejects an issuedAt 5 s off', async () => {
  const { input, verify } = await signedBy()
  expect(await verify({ ...input, issuedAt: '2026-12-14T13:48:49.619Z' })).toBe(false)
})

test('rejects a notBefore in the future', async () => {
  const { input, verify } = await signedBy()
  expect(await verify({ ...input, notBefore: '2026-12-14T13:48:44.619Z' })).toBe(true)
  expect(await verify({ ...input, notBefore: '2026-12-14T13:48:51.000Z' })).toBe(false)
})

test('rejects the fixed signature that a small-order key would accept for any message', async () => {
  const identity = new Uint8Array(32)
  identity[0] = 1
  const input = challenge(getAddressDecoder().decode(identity))
  const signature = [1, ...Array(63).fill(0)]
  const signedMessage = [...new TextEncoder().encode(createSignInMessageText(input))]
  expect(await verifySiws(input, { signature, signedMessage }, NOW)).toBe(false)
})

test("accepts the MWA fallback's base64url message that older app builds send undecoded", async () => {
  const { wallet, input } = await signedBy()
  const { signature, signedMessage } = await wallet.sign(input)
  const base64url = Buffer.from(signedMessage).toString('base64url')
  const sent = { signature, signedMessage: [...new TextEncoder().encode(base64url)] }
  expect(await verifySiws(input, sent, NOW)).toBe(true)
  expect(warn).not.toHaveBeenCalled()
})
