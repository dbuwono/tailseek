import { isAddress } from '@solana/kit'
import type { ApiError, Card, HoldingsResponse, MeResponse, SignInOutputBody, VerifyResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import type { Identity } from '../chain'
import { fail, gone, iso, readJson } from '../http'
import { clientIp, createRateLimiter } from '../limits'
import { narrativeDna } from '../metrics/metrics'
import { createQuests } from '../quests/quests'
import { parsePrivacyUpdate, signInProfile, toProfile, updatePrivacy } from './profiles'
import { bearerToken, createSession, endSession, requireSession, type AuthEnv } from './sessions'
import { isExpired, issueSignIn, takeSignIn, verifySiws } from './siws'

const SIGNATURE_BYTES = 64
const MAX_MESSAGE_BYTES = 1024

const isBytes = (value: unknown, min: number, max: number): value is number[] =>
  Array.isArray(value) &&
  value.length >= min &&
  value.length <= max &&
  value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)

function parseOutput(value: unknown): SignInOutputBody | null {
  if (!value || typeof value !== 'object') return null
  const { signature, signedMessage } = value as Record<string, unknown>
  if (!isBytes(signature, SIGNATURE_BYTES, SIGNATURE_BYTES) || !isBytes(signedMessage, 1, MAX_MESSAGE_BYTES))
    return null
  return { signature, signedMessage }
}

const IDENTITY_TTL_MS = 3_600_000
const REFRESH_EVERY_MS = 60_000
// Allow for carrier NAT and venues where many new wallets share one IP.
const NEW_PROFILES_PER_HOUR = 120

export function authRoutes(deps: Deps) {
  const { db, write, env, now, chain, metrics, live } = deps
  const quests = createQuests(deps)
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const identityReadAt = new Map<string, number>()
  const allowNewProfile = createRateLimiter(now, NEW_PROFILES_PER_HOUR, 3_600_000)
  /** Keep identity reads in memory so refresh throttling needs no database write. */
  const storeIdentity = async (address: string, identity: Identity, create: boolean) => {
    const profile = await write(async (tx) => {
      const stored = await signInProfile(tx, address, identity, now(), create)
      if (!stored) return null
      for (const id of [stored.profile.id, ...stored.displaced]) await live.refresh(tx, id)
      return stored.profile
    })
    if (profile) identityReadAt.set(profile.id, now())
    return profile
  }

  app.post('/auth/nonce', async (c) => {
    const body = await readJson(c)
    if (typeof body?.address !== 'string' || !isAddress(body.address))
      return fail(c, 400, 'bad_request', 'address must be a Solana address.')
    return c.json({ signInInput: await issueSignIn(db, body.address, env.publicBaseUrl, now()) })
  })

  /** Verify against the stored SIWS payload so the client cannot substitute sign-in fields. */
  app.post('/auth/verify', async (c) => {
    const body = await readJson(c)
    const nonce = (body?.signInInput as { nonce?: unknown } | undefined)?.nonce
    const output = parseOutput(body?.signInOutput)
    if (typeof nonce !== 'string' || !output)
      return fail(c, 400, 'bad_request', 'Send signInInput and signInOutput from the wallet.')
    const stored = await takeSignIn(db, nonce)
    if (!stored) return fail(c, 401, 'nonce_used', 'This sign-in request is used or unknown. Start again.')
    if (isExpired(stored, now())) return fail(c, 401, 'nonce_expired', 'This sign-in request is older than 5 minutes.')
    if (!(await verifySiws(stored, output, now())))
      return fail(c, 401, 'bad_signature', 'The signature does not match.')
    const [known] = await db`select 1 from profiles where address = ${stored.address}`
    if (!known && !allowNewProfile(clientIp(c)))
      return fail(c, 429, 'rate_limited', 'Too many new accounts from this network. Try again later.')
    const profile = await storeIdentity(stored.address, await chain.readIdentity(stored.address), true)
    if (!profile) return gone(c)
    metrics.start(profile.address, (wallet) => live.setMetrics(profile.id, wallet))
    const token = await createSession(db, profile.id, now())
    return c.json({ token, profile: toProfile(profile) } satisfies VerifyResponse)
  })

  app.delete('/auth/session', async (c) => {
    const token = bearerToken(c)
    if (token) await endSession(db, token)
    return c.body(null, 204)
  })

  /** Refresh on /me so a new Genesis Token or name appears without requiring another signature. */
  app.get('/me', session, async (c) => {
    const stale = now() - (identityReadAt.get(c.var.profile.id) ?? 0) > IDENTITY_TTL_MS
    let profile = c.var.profile
    if (stale) {
      const stored = await storeIdentity(profile.address, await chain.readIdentity(profile.address), false)
      if (!stored) return gone(c)
      profile = stored
    }
    return c.json({
      profile: toProfile(profile),
      metricsStatus: (await metrics.read(profile.address)).status,
    } satisfies MeResponse)
  })

  app.put('/me/privacy', session, async (c) => {
    const update = parsePrivacyUpdate(await readJson(c))
    if (!update) return fail(c, 400, 'bad_request', 'Send preset, toggles, autoApprove and hiddenTokens.')
    const row = await write(async (tx) => {
      const changed = await updatePrivacy(tx, c.var.profile.id, update)
      if (changed) await live.refresh(tx, changed.id)
      return changed
    })
    if (!row) return gone(c)
    return c.json({ profile: toProfile(row) })
  })

  app.get('/me/holdings', session, async (c) => {
    const holdings = await metrics.holdings(c.var.profile.address)
    const quotes = holdings.length > 0 ? await metrics.quotes(holdings) : []
    return c.json({ holdings, quotes } satisfies HoldingsResponse)
  })

  /** Persist the per-profile refresh limit so a restart cannot reset it. */
  app.post('/me/holdings/refresh', session, async (c) => {
    const { id, address } = c.var.profile
    const at = now()
    const { taken, last } = await write(async (tx) => {
      const updated = await tx`
        update profiles set holdings_refreshed_at = ${iso(at)}::timestamptz
        where id = ${id}
          and (holdings_refreshed_at is null or holdings_refreshed_at <= ${iso(at - REFRESH_EVERY_MS)}::timestamptz)
        returning id`
      if (updated.length > 0) return { taken: true, last: null }
      const [row] = await tx<{ last: Date }[]>`select holdings_refreshed_at as last from profiles where id = ${id}`
      return { taken: false, last: row?.last ?? null }
    })
    if (!taken) {
      if (!last) return gone(c)
      const retryAfter = Math.max(1, Math.ceil((last.getTime() + REFRESH_EVERY_MS - at) / 1000))
      c.header('retry-after', String(retryAfter))
      return c.json(
        { error: 'rate_limited', message: `Try again in ${retryAfter} s.`, retryAfter } satisfies ApiError,
        429,
      )
    }
    await metrics.expire(address)
    metrics.start(address, (wallet) => live.setMetrics(id, wallet), true)
    return c.body(null, 202)
  })

  app.get('/me/card', session, async (c) => {
    const address = c.var.profile.address
    await metrics.recheck(address)
    const { status, metrics: card } = await metrics.read(address)
    if (status === 'pending') metrics.start(address, (wallet) => live.setMetrics(c.var.profile.id, wallet))
    // The share card is built from this, so a switched-off token must not reach it.
    const hidden = new Set(c.var.profile.hidden_tokens)
    const holdings = (card?.holdings ?? []).filter(({ token }) => !hidden.has(token))
    const quotes =
      holdings.length > 0 ? await metrics.quotes(holdings.map(({ token, symbol }) => ({ token, symbol }))) : []
    const badges = await quests.badges(c.var.profile.id, status, holdings)
    return c.json({
      holdings,
      quotes,
      narrativeDna: narrativeDna((card?.dna ?? []).filter(({ token }) => !hidden.has(token))),
      badges,
      metricsStatus: status,
    } satisfies Card)
  })

  return app
}
