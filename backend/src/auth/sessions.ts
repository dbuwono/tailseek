import type { Context, MiddlewareHandler } from 'hono'
import { createHash } from 'node:crypto'

import type { Sql } from '../db'
import { fail, iso } from '../http'
import type { ProfileRow } from './profiles'

export type AuthEnv = { Variables: { profile: ProfileRow } }

const SESSION_TTL_MS = 24 * 3_600_000
const SWEEP_GRACE_MS = 7 * 24 * 3_600_000

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/** The token of an `Authorization: Bearer <token>` header, or null. */
export const bearerToken = (c: Context) => c.req.header('authorization')?.match(/^Bearer (\S+)$/)?.[1] ?? null

/**
 * Makes a bearer token of 32 random bytes and stores only its SHA-256, so a copy of the database cannot sign anyone in.
 * Sessions expired for more than 7 days are deleted here: the grace period lets a late request still get
 * `session_expired`, whatever other users do.
 */
export async function createSession(db: Sql, profileId: string, now: number): Promise<string> {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  await db`delete from sessions where expires_at < ${iso(now - SWEEP_GRACE_MS)}`
  await db`insert into sessions (token_hash, profile_id, expires_at)
            values (${hash(token)}, ${profileId}, ${iso(now + SESSION_TTL_MS)})`
  return token
}

/** Sign-out ends the session on the server too, so a copy of the token stops working at once, not after 24 hours. */
export async function endSession(db: Sql, token: string) {
  await db`delete from sessions where token_hash = ${hash(token)}`
}

/**
 * The session token of a request: the bearer header, else the `token` query value. Only the WebSocket upgrade and
 * the rate limit key read the query value, because a browser WebSocket cannot set a header.
 */
export const sessionToken = (c: Context) => bearerToken(c) ?? c.req.query('token') ?? null

type Session = { profile: ProfileRow; expired: boolean; expiresAt: number }

/** The session reads of the requests in flight, by request, so one request reads one token once. */
const reads = new WeakMap<Request, { token: string; session: Promise<Session | null> }>()

/**
 * The profile of a session token, `expired` when the 24 hours are over, or null when the token is unknown.
 * `expiresAt` is in epoch milliseconds. One request reads one token once: the rate limit key, `requireSession`
 * and the WebSocket upgrade share the read, so a signed-in request costs one session query.
 */
export function readSession(c: Context, db: Sql, token: string, now: number): Promise<Session | null> {
  const cached = reads.get(c.req.raw)
  if (cached?.token === token) return cached.session
  const session = (async () => {
    const [row] = await db<(ProfileRow & { expires_at: Date })[]>`
      select p.*, s.expires_at from sessions s join profiles p on p.id = s.profile_id where s.token_hash = ${hash(token)}`
    if (!row) return null
    const { expires_at, ...profile } = row
    return { profile, expired: now > expires_at.getTime(), expiresAt: expires_at.getTime() }
  })()
  reads.set(c.req.raw, { token, session })
  return session
}

/** Lets a request through only with a live bearer token, and puts the profile in `c.var.profile`. */
export function requireSession(db: Sql, now: () => number): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    const token = bearerToken(c)
    const session = token ? await readSession(c, db, token, now()) : null
    if (!session) return fail(c, 401, 'unauthorized', 'Sign in first.')
    if (session.expired) return fail(c, 401, 'session_expired', 'The session is over. Sign in again.')
    c.set('profile', session.profile)
    await next()
  }
}
