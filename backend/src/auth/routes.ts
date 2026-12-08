import { isAddress } from '@solana/kit'
import type { HoldingsResponse, MeResponse, SignInOutputBody, VerifyResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { fail, readJson } from '../http'
import { createHoldingsReader } from '../metrics/holdings'
import { parsePrivacyUpdate, readMetricsStatus, signInProfile, toProfile, updatePrivacy } from './profiles'
import { createSession, requireSession, type AuthEnv } from './sessions'
import { isExpired, issueSignIn, takeSignIn, verifySiws } from './siws'

const SIGNATURE_BYTES = 64
const MAX_MESSAGE_BYTES = 1024

const isBytes = (value: unknown, min: number, max: number): value is number[] =>
  Array.isArray(value) &&
  value.length >= min &&
  value.length <= max &&
  value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)

/** Checks the wallet result at the trust boundary: a 64-byte signature and a signed message of 1 KB at most. */
function parseOutput(value: unknown): SignInOutputBody | null {
  if (!value || typeof value !== 'object') return null
  const { signature, signedMessage } = value as Record<string, unknown>
  if (!isBytes(signature, SIGNATURE_BYTES, SIGNATURE_BYTES) || !isBytes(signedMessage, 1, MAX_MESSAGE_BYTES))
    return null
  return { signature, signedMessage }
}

/**
 * Sign-in (`/auth/nonce`, `/auth/verify`) and the signed-in profile (`/me`, `/me/privacy`, `/me/holdings`). Verify
 * reads only the nonce from `signInInput`; everything else comes from the stored copy. A privacy change reaches the
 * room the user is in at once.
 */
export function authRoutes({ db, env, now, chain, coingecko, live }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const holdings = createHoldingsReader({ db, coingecko, now })

  app.post('/auth/nonce', async (c) => {
    const body = await readJson(c)
    if (typeof body?.address !== 'string' || !isAddress(body.address))
      return fail(c, 400, 'bad_request', 'address must be a Solana address.')
    return c.json({ signInInput: issueSignIn(db, body.address, env.publicBaseUrl, now()) })
  })

  app.post('/auth/verify', async (c) => {
    const body = await readJson(c)
    const nonce = (body?.signInInput as { nonce?: unknown } | undefined)?.nonce
    const output = parseOutput(body?.signInOutput)
    if (typeof nonce !== 'string' || !output)
      return fail(c, 400, 'bad_request', 'Send signInInput and signInOutput from the wallet.')
    const stored = takeSignIn(db, nonce)
    if (!stored) return fail(c, 401, 'nonce_used', 'This sign-in request is used or unknown. Start again.')
    if (isExpired(stored, now())) return fail(c, 401, 'nonce_expired', 'This sign-in request is older than 5 minutes.')
    if (!verifySiws(stored, output)) return fail(c, 401, 'bad_signature', 'The signature does not match.')
    const { profile, displaced } = signInProfile(db, stored.address, await chain.readIdentity(stored.address), now())
    for (const id of [profile.id, ...displaced]) live.refresh(id)
    return c.json({ token: createSession(db, profile.id, now()), profile: toProfile(profile) } satisfies VerifyResponse)
  })

  app.get('/me', session, (c) => {
    const profile = c.var.profile
    const metricsStatus = readMetricsStatus(db, profile.address)
    return c.json({ profile: toProfile(profile), metricsStatus } satisfies MeResponse)
  })

  app.put('/me/privacy', session, async (c) => {
    const update = parsePrivacyUpdate(await readJson(c))
    if (!update) return fail(c, 400, 'bad_request', 'Send preset, toggles, autoApprove and hiddenTokens.')
    const row = updatePrivacy(db, c.var.profile.id, update)
    live.refresh(row.id)
    return c.json({ profile: toProfile(row) })
  })

  app.get('/me/holdings', session, async (c) => {
    return c.json({ holdings: await holdings(c.var.profile.address) } satisfies HoldingsResponse)
  })

  return app
}
