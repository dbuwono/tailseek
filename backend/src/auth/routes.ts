import { isAddress } from '@solana/kit'
import type { ApiError, Card, HoldingsResponse, MeResponse, SignInOutputBody, VerifyResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import type { Identity } from '../chain'
import { fail, gone, iso, readJson } from '../http'
import { narrativeDna } from '../metrics/metrics'
import { createQuests } from '../quests/quests'
import { parsePrivacyUpdate, signInProfile, toProfile, updatePrivacy } from './profiles'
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
 * Sign-in (`/auth/nonce`, `/auth/verify`) and the signed-in profile (`/me`, `/me/privacy`, `/me/holdings`,
 * `/me/holdings/refresh`, `/me/card`). Verify reads only the nonce from `signInInput`; everything else comes from the
 * stored copy. A sign-in starts the wallet scan, so My card is often ready when the app asks. A privacy change reaches
 * the room at once.
 */
const IDENTITY_TTL_MS = 3_600_000
const REFRESH_EVERY_MS = 60_000

export function authRoutes(deps: Deps) {
  const { db, env, now, chain, metrics, live } = deps
  const quests = createQuests(deps)
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  // ponytail: in memory, so a restart costs each user one extra read; it holds one number per signed-in profile.
  const identityReadAt = new Map<string, number>()
  /** Stores what the chain said about a wallet; a field the read failed on keeps its stored value. */
  const storeIdentity = (address: string, identity: Identity) => {
    const { profile, displaced } = signInProfile(db, address, identity, now())
    identityReadAt.set(profile.id, now())
    for (const id of [profile.id, ...displaced]) live.refresh(id)
    return profile
  }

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
    const profile = storeIdentity(stored.address, await chain.readIdentity(stored.address))
    metrics.start(profile.address, (wallet) => live.setMetrics(profile.id, wallet))
    return c.json({ token: createSession(db, profile.id, now()), profile: toProfile(profile) } satisfies VerifyResponse)
  })

  /** A session lasts a day, so /me reads the chain again after an hour: a Genesis Token or name gained (or a failed read at sign-in) shows without signing in again. */
  app.get('/me', session, async (c) => {
    const stale = now() - (identityReadAt.get(c.var.profile.id) ?? 0) > IDENTITY_TTL_MS
    let profile = c.var.profile
    if (stale) {
      const identity = await chain.readIdentity(profile.address)
      // The account may be deleted during the read, and storing would create it again.
      if (!db.query('select 1 from profiles where id = ?').get(profile.id)) return gone(c)
      profile = storeIdentity(profile.address, identity)
    }
    return c.json({
      profile: toProfile(profile),
      metricsStatus: metrics.read(profile.address).status,
    } satisfies MeResponse)
  })

  app.put('/me/privacy', session, async (c) => {
    const update = parsePrivacyUpdate(await readJson(c))
    if (!update) return fail(c, 400, 'bad_request', 'Send preset, toggles, autoApprove and hiddenTokens.')
    const row = updatePrivacy(db, c.var.profile.id, update)
    if (!row) return gone(c)
    live.refresh(row.id)
    return c.json({ profile: toProfile(row) })
  })

  app.get('/me/holdings', session, async (c) => {
    return c.json({ holdings: await metrics.holdings(c.var.profile.address) } satisfies HoldingsResponse)
  })

  /**
   * Reads the caller's wallet again: makes its cached metrics stale (they stay shown, and a failed build keeps them),
   * deletes its picker list (never a shared per-token cache), starts a new build that does not join a running one, and
   * answers 202 at once. `/me/card` is `pending` until the build ends. Once per minute per profile; the time is
   * stored, so a restart does not reset it.
   */
  app.post('/me/holdings/refresh', session, async (c) => {
    const { id, address } = c.var.profile
    const at = now()
    const taken = db
      .query(
        'update profiles set holdings_refreshed_at = ? where id = ? and (holdings_refreshed_at is null or holdings_refreshed_at <= ?) returning id',
      )
      .get(iso(at), id, iso(at - REFRESH_EVERY_MS))
    if (!taken) {
      const row = db.query('select holdings_refreshed_at as last from profiles where id = ?').get(id) as {
        last: string
      } | null
      if (!row) return gone(c)
      const retryAfter = Math.max(1, Math.ceil((Date.parse(row.last) + REFRESH_EVERY_MS - at) / 1000))
      c.header('retry-after', String(retryAfter))
      return c.json(
        { error: 'rate_limited', message: `Try again in ${retryAfter} s.`, retryAfter } satisfies ApiError,
        429,
      )
    }
    metrics.expire(address)
    metrics.start(address, (wallet) => live.setMetrics(id, wallet), true)
    return c.body(null, 202)
  })

  /** My card. Once per 2 minutes it first checks the token list, so a token bought shows without a refresh. */
  app.get('/me/card', session, async (c) => {
    const address = c.var.profile.address
    await metrics.recheck(address)
    const { status, metrics: card } = metrics.read(address)
    if (status === 'pending') metrics.start(address, (wallet) => live.setMetrics(c.var.profile.id, wallet))
    const holdings = card?.holdings ?? []
    return c.json({
      holdings,
      quotes: holdings.length > 0 ? await metrics.quotes(holdings.map(({ token, symbol }) => ({ token, symbol }))) : [],
      narrativeDna: narrativeDna(card?.dna ?? []),
      badges: quests.badges(c.var.profile.id, status, holdings),
      metricsStatus: status,
    } satisfies Card)
  })

  return app
}
