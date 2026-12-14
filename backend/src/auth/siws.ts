import { address, getAddressEncoder, getPublicKeyFromAddress, signatureBytes, verifySignature } from '@solana/kit'
import { parseSignInMessage, verifySignIn } from '@solana/wallet-standard-util'
import type { SignInInput, SignInOutputBody } from '@tailseek/sdk'

import type { Sql } from '../db'
import { iso } from '../http'

const NONCE_TTL_MS = 5 * 60_000
const SWEEP_GRACE_MS = 24 * 3_600_000

const randomHex = (bytes: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('hex')

/** Store the server-issued SIWS payload so verification never trusts client-supplied fields. */
export async function issueSignIn(db: Sql, owner: string, publicBaseUrl: string, now: number): Promise<SignInInput> {
  const input: SignInInput = {
    domain: new URL(publicBaseUrl).host,
    address: owner,
    statement: 'Sign in to Tailseek',
    uri: publicBaseUrl,
    version: '1',
    nonce: randomHex(16),
    issuedAt: iso(now),
    expirationTime: iso(now + NONCE_TTL_MS),
  }
  await db`delete from nonces where expires_at < ${iso(now - SWEEP_GRACE_MS)}`
  await db`insert into nonces (nonce, address, payload, expires_at)
            values (${input.nonce}, ${owner}, ${input}, ${input.expirationTime})`
  return input
}

/** Consume the nonce before signature verification so concurrent requests cannot both use it. */
export async function takeSignIn(db: Sql, nonce: string): Promise<SignInInput | null> {
  const [row] = await db<{ payload: SignInInput }[]>`delete from nonces where nonce = ${nonce} returning payload`
  return row?.payload ?? null
}

export const isExpired = (input: SignInInput, now: number) => iso(now) > input.expirationTime

/** Use the stored address for signature verification so a different wallet cannot complete sign-in. */
export async function verifySiws(input: SignInInput, output: SignInOutputBody, now: number): Promise<boolean> {
  const signedMessage = decodeBase64Text(Uint8Array.from(output.signedMessage))
  const signature = Uint8Array.from(output.signature)
  const exact = verifySignIn(input, {
    account: {
      address: input.address,
      publicKey: getAddressEncoder().encode(address(input.address)),
      chains: [],
      features: [],
    },
    signedMessage,
    signature,
  })
  if (exact) return true
  const check = await checkWalletFormat(input, signedMessage, signature, now)
  // Field names only, never values: this line is how we learn what a wallet changed.
  const outcome =
    'reject' in check
      ? `rejected: ${check.reject}`
      : `accepted: differed=${check.differed.join(',') || 'none'} signatureStripped=${check.stripped}`
  console.warn(`siws exact check failed, ${outcome}`)
  return !('reject' in check)
}

const BASE64_TEXT = /^[A-Za-z0-9+/_-]+={0,2}$/

/** App builds before the base64url fix pass MWA's sign-in fallback text on undecoded; a SIWS message is never base64. */
function decodeBase64Text(bytes: Uint8Array): Uint8Array {
  const text = new TextDecoder().decode(bytes)
  return BASE64_TEXT.test(text) ? new Uint8Array(Buffer.from(text, 'base64')) : bytes
}

type Parsed = NonNullable<ReturnType<typeof parseSignInMessage>>
type WalletCheck = { reject: string } | { differed: string[]; stripped: boolean }

// Wallets may print the times without milliseconds.
const TIME_SLACK_MS = 1_000

const sameInstant = (a: string | undefined, b: string) => Math.abs(Date.parse(a ?? '') - Date.parse(b)) <= TIME_SLACK_MS

/** Domain, address and nonce stay exact: the single-use server nonce is what binds the wallet's text to this challenge. */
function firstMismatch(input: SignInInput, parsed: Parsed, now: number): string | null {
  for (const field of ['domain', 'address', 'nonce'] as const) if (parsed[field] !== input[field]) return field
  for (const field of ['statement', 'uri', 'version'] as const)
    if (parsed[field] !== undefined && parsed[field] !== input[field]) return field
  for (const field of ['issuedAt', 'expirationTime'] as const)
    if (!sameInstant(parsed[field], input[field])) return field
  if (parsed.notBefore !== undefined && !(Date.parse(parsed.notBefore) <= now)) return 'notBefore'
  return null
}

/** MWA wallets format the SIWS text themselves, so check their own signed bytes rather than a re-created message. */
async function checkWalletFormat(
  input: SignInInput,
  signedMessage: Uint8Array,
  signature: Uint8Array,
  now: number,
): Promise<WalletCheck> {
  const key = await getPublicKeyFromAddress(address(input.address))
  const bytes = signatureBytes(signature)
  let message = signedMessage
  if (!(await verifySignature(key, bytes, message))) {
    // The sign_messages convention returns the message with its signature appended.
    message = signedMessage.subarray(0, -signature.length)
    const appended =
      signedMessage.length > signature.length &&
      Buffer.from(signedMessage.subarray(-signature.length)).equals(signature)
    if (!appended || !(await verifySignature(key, bytes, message))) return { reject: 'bad_signature_bytes' }
  }
  const parsed = parseSignInMessage(message)
  if (!parsed) return { reject: 'unparsable' }
  const mismatch = firstMismatch(input, parsed, now)
  if (mismatch) return { reject: mismatch }
  const stored: Partial<Parsed> = input
  const fields = Object.keys(parsed) as (keyof Parsed)[]
  const differed = fields.filter((field) => JSON.stringify(parsed[field]) !== JSON.stringify(stored[field]))
  return { differed, stripped: message !== signedMessage }
}
