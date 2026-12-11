import type { Context, MiddlewareHandler } from 'hono'
import { createHash } from 'node:crypto'

import type { Sql } from '../db'
import { fail, iso } from '../http'
import type { ProfileRow } from './profiles'

export type AuthEnv = { Variables: { profile: ProfileRow } }

const SESSION_TTL_MS = 24 * 3_600_000
const SWEEP_GRACE_MS = 7 * 24 * 3_600_000

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

export const bearerToken = (c: Context) => c.req.header('authorization')?.match(/^Bearer (\S+)$/)?.[1] ?? null

/** Store only the bearer token's hash so a database copy cannot authenticate a user. */
export async function createSession(db: Sql, profileId: string, now: number): Promise<string> {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  await db`delete from sessions where expires_at < ${iso(now - SWEEP_GRACE_MS)}`
  await db`insert into sessions (token_hash, profile_id, expires_at)
            values (${hash(token)}, ${profileId}, ${iso(now + SESSION_TTL_MS)})`
  return token
}

/** Revoke server sessions at sign-out so a copied token cannot be reused. */
export async function endSession(db: Sql, token: string) {
  await db`delete from sessions where token_hash = ${hash(token)}`
}

/** Accept query tokens for socket upgrades because browser WebSockets cannot send headers. */
export const sessionToken = (c: Context) => bearerToken(c) ?? c.req.query('token') ?? null

type Session = { profile: ProfileRow; expired: boolean; expiresAt: number }

/** Share the session lookup because middleware and the handler both need it. */
const reads = new WeakMap<Request, { token: string; session: Promise<Session | null> }>()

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
