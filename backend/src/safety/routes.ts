import { isAddress } from '@solana/kit'
import { LEGAL_PATHS } from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { stillHeld } from '../db'
import { fail, iso, readJson } from '../http'
import { holdingsKey } from '../metrics/holdings'
import { PRIVACY_PAGE, TERMS_PAGE } from './legal'

const MAX_REASON_LENGTH = 500

/** Return the same report response for unknown wallets so callers cannot enumerate accounts. */
export function safetyRoutes({ db, write, now, live, hub }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)

  function target(c: Context<AuthEnv>, address: unknown): string | Response {
    if (typeof address !== 'string' || !isAddress(address))
      return fail(c, 400, 'bad_request', 'Send address: the Solana address of a member.')
    if (address === c.var.profile.address) return fail(c, 400, 'bad_request', 'This is your own address.')
    return address
  }

  app.get(LEGAL_PATHS.privacy, (c) => c.html(PRIVACY_PAGE))
  app.get(LEGAL_PATHS.terms, (c) => c.html(TERMS_PAGE))

  app.post('/blocks', session, async (c) => {
    const address = target(c, (await readJson(c))?.address)
    if (address instanceof Response) return address
    const me = c.var.profile.id
    await write(async (tx) => {
      const added = await tx`
        insert into blocks (blocker_profile_id, blocked_address, created_at)
        select ${me}::text, ${address}::text, ${iso(now())}::timestamptz
        where exists (select 1 from profiles where address = ${address})
        on conflict do nothing`
      if (added.count > 0) await live.refresh(tx, me)
    })
    return c.body(null, 204)
  })

  app.post('/reports', session, async (c) => {
    const body = await readJson(c)
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
    const roomId = body?.roomId ?? null
    const length = [...reason].length
    if (length === 0 || length > MAX_REASON_LENGTH || (roomId !== null && typeof roomId !== 'string'))
      return fail(c, 400, 'bad_request', 'Send address, a reason of 1 to 500 characters and an optional roomId.')
    const address = target(c, body?.address)
    if (address instanceof Response) return address
    const missing = await write(async (tx) => {
      if (roomId !== null && (await tx`select 1 from rooms where id = ${roomId}`).length === 0)
        return fail(c, 404, 'not_found', 'No room with this ID.')
      await tx`
        insert into reports (reporter_profile_id, target_address, room_id, reason, created_at)
        select ${c.var.profile.id}::text, ${address}::text, ${roomId}::text, ${reason}::text, ${iso(now())}::timestamptz
        where exists (select 1 from profiles where address = ${address})
        on conflict (reporter_profile_id, target_address)
        do update set room_id = excluded.room_id, reason = excluded.reason, created_at = excluded.created_at`
      return null
    })
    return missing ?? c.body(null, 204)
  })

  /** Keep other people's blocks across account deletion so signing in again cannot bypass them. */
  /** Anonymize others' quest credits so their progress survives deletion. */
  app.delete('/me', session, async (c) => {
    const { id, address } = c.var.profile
    await write(async (tx) => {
      await tx`delete from handshakes where profile_a = ${id} or profile_b = ${id}`
      await tx`delete from wallet_metrics_cache where address = ${address}`
      await tx`delete from token_cache where key = ${holdingsKey(address)}`
      await tx`delete from nonces where address = ${address}`
      await tx`
        update quest_credits set other_profile_id = replace(gen_random_uuid()::text, '-', '')
        where other_profile_id = ${id}`
      await tx`delete from profiles where id = ${id}`
      const hosted = await tx<{ id: string }[]>`
        select id from rooms where host_profile_id = ${id} and closed_at is null order by id`
      for (const room of hosted) await live.close(tx, room.id)
      stillHeld(tx)
      live.forget(id)
    })
    hub.drop(id)
    return c.body(null, 204)
  })

  return app
}
