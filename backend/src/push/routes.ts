import { PUSH_LIMITS } from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, iso, readJson } from '../http'

const TOKEN = new RegExp(`^[A-Za-z0-9_:-]{${PUSH_LIMITS.minTokenLength},${PUSH_LIMITS.maxTokenLength}}$`)

/** The token of the body, or null when it is not one as `PUSH_LIMITS` says. */
async function tokenOf(c: Context) {
  const token = (await readJson(c))?.token
  return typeof token === 'string' && TOKEN.test(token) ? token : null
}

/**
 * `PUT /me/push-token` and `DELETE /me/push-token` (see `PushTokenRequest`). The put moves the token to the caller and
 * keeps the caller's `PUSH_LIMITS.maxTokens` newest, in one write. A caller whose account went while the request
 * waited meets the profile key, which `app.ts` answers as a gone account. The delete needs no session: only the phone
 * and Google know the token, so the token is the proof, and the app can send it after its session ended.
 */
export function pushRoutes({ db, write, now }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const refuse = (c: Context) => fail(c, 400, 'bad_request', 'token must be an FCM registration token.')

  app.put('/me/push-token', session, async (c) => {
    const token = await tokenOf(c)
    if (!token) return refuse(c)
    const me = c.var.profile.id
    await write(async (tx) => {
      await tx`
        insert into push_tokens (token, profile_id, updated_at) values (${token}, ${me}, ${iso(now())})
        on conflict (token) do update set profile_id = excluded.profile_id, updated_at = excluded.updated_at`
      await tx`
        delete from push_tokens where profile_id = ${me} and token not in (
          select token from push_tokens where profile_id = ${me}
          order by updated_at desc, token limit ${PUSH_LIMITS.maxTokens})`
    })
    return c.body(null, 204)
  })

  app.delete('/me/push-token', async (c) => {
    const token = await tokenOf(c)
    if (!token) return refuse(c)
    await write((tx) => tx`delete from push_tokens where token = ${token}`)
    return c.body(null, 204)
  })

  return app
}
