import type { Database } from 'bun:sqlite'
import { address, getAddressEncoder } from '@solana/kit'
import { verifySignIn } from '@solana/wallet-standard-util'
import type { SignInInput, SignInOutputBody } from '@tailseek/sdk'

import { iso } from '../http'

const NONCE_TTL_MS = 5 * 60_000
const SWEEP_GRACE_MS = 24 * 3_600_000

const randomHex = (bytes: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('hex')

/**
 * Builds the whole SIWS payload on the server and stores it, so verify never trusts a payload from the request. The
 * domain is the host of PUBLIC_BASE_URL, which `loadEnv` checked. Nonces expired for more than a day are deleted
 * here: the grace day lets a late verify still get `nonce_expired`, whatever other users do.
 */
export function issueSignIn(db: Database, owner: string, publicBaseUrl: string, now: number): SignInInput {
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
  db.run('delete from nonces where expires_at < ?', [iso(now - SWEEP_GRACE_MS)])
  db.run('insert into nonces (nonce, address, payload, expires_at) values (?, ?, ?, ?)', [
    input.nonce,
    owner,
    JSON.stringify(input),
    input.expirationTime,
  ])
  return input
}

/**
 * Removes the stored payload of a nonce and returns it, or null when the nonce is unknown or used. The delete comes
 * first, so a nonce works once even when the signature check then fails, and two requests with one nonce cannot both
 * pass.
 */
export function takeSignIn(db: Database, nonce: string): SignInInput | null {
  const row = db.query('delete from nonces where nonce = ? returning payload').get(nonce) as {
    payload: string
  } | null
  return row ? JSON.parse(row.payload) : null
}

export const isExpired = (input: SignInInput, now: number) => iso(now) > input.expirationTime

/**
 * Checks the wallet signature against the stored payload, as the Solana Mobile Genesis Token guide says. The address
 * and its public key come from the stored payload, never from the request: a wallet that signs with another account
 * fails here.
 */
export function verifySiws(input: SignInInput, output: SignInOutputBody): boolean {
  return verifySignIn(input, {
    account: {
      address: input.address,
      publicKey: getAddressEncoder().encode(address(input.address)),
      chains: [],
      features: [],
    },
    signedMessage: Uint8Array.from(output.signedMessage),
    signature: Uint8Array.from(output.signature),
  })
}
