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

/**
 * Safety (spec 5.13): block and report. A block hides both people from each other at once, in every room view and
 * pin, and stops waves, accepts and handshakes between them. A report keeps the reporter, the address, the room and
 * the reason; one reporter keeps one report per address (a unique index), so a new report replaces the old one. An
 * address that no profile has gets the same 204 and stores nothing: the answer never tells whether a wallet uses
 * Tailseek, and a client cannot fill the tables with made-up addresses. The insert itself checks that a profile has
 * the address, so the check and the write are one statement.
 */
export function safetyRoutes({ db, write, now, live, hub }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)

  /** The address of another member as the body gives it, or the error response. */
  function target(c: Context<AuthEnv>, address: unknown): string | Response {
    if (typeof address !== 'string' || !isAddress(address))
      return fail(c, 400, 'bad_request', 'Send address: the Solana address of a member.')
    if (address === c.var.profile.address) return fail(c, 400, 'bad_request', 'This is your own address.')
    return address
  }

  app.get(LEGAL_PATHS.privacy, (c) => c.html(PRIVACY_PAGE))
  app.get(LEGAL_PATHS.terms, (c) => c.html(TERMS_PAGE))

  /** Only a block that added a row reads the room view again, so a second block of the same person sends nothing. */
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

  /** The room check and the report run in one write. */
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

  /**
   * Deletes the account in one write: the profile with its sessions, waves, reports, blocks, badges, room visits,
   * quest progress, direct message threads of both sides and push tokens (by cascade), its handshake rows, the cached metrics and
   * picker list of its wallet, its sign-in nonces, and the centers of its open rooms, which close. The quest progress
   * of other people stays, but their rows get a random ID in place of the profile ID. It keeps what other people made
   * about the address (their reports and blocks), so a new sign-in with the same wallet stays blocked. In the same
   * write the members of its rooms get `removed` and the user leaves its room, last; a join that runs after it finds
   * no profile, so the user is never in a room again. After the commit its sockets close with `sessionExpired`; a
   * crash there leaves no stored data behind.
   */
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
