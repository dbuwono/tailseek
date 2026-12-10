import { address, getAddressEncoder } from '@solana/kit'
import { verifySignIn } from '@solana/wallet-standard-util'
import type { SignInInput, SignInOutputBody } from '@tailseek/sdk'

import type { Sql } from '../db'
import { iso } from '../http'

const NONCE_TTL_MS = 5 * 60_000
const SWEEP_GRACE_MS = 24 * 3_600_000

const randomHex = (bytes: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('hex')

/**
 * Builds the whole SIWS payload on the server and stores it, so verify never trusts a payload from the request. The
 * domain is the host of PUBLIC_BASE_URL, which `loadEnv` checked. Nonces expired for more than a day are deleted
 * here: the grace day lets a late verify still get `nonce_expired`, whatever other users do.
 */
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

/**
 * Removes the stored payload of a nonce and returns it, or null when the nonce is unknown or used. The delete comes
 * first, so a nonce works once even when the signature check then fails, and two requests with one nonce cannot both
 * pass.
 */
export async function takeSignIn(db: Sql, nonce: string): Promise<SignInInput | null> {
  const [row] = await db<{ payload: SignInInput }[]>`delete from nonces where nonce = ${nonce} returning payload`
  return row?.payload ?? null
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
