import { isAddress } from '@solana/kit'
import { LEGAL_PATHS } from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, iso, readJson } from '../http'
import { holdingsKey } from '../metrics/holdings'
import { PRIVACY_PAGE, TERMS_PAGE } from './legal'

const MAX_REASON_LENGTH = 500

/**
 * Safety (spec 5.13): block and report. A block hides both people from each other at once, in every room view and
 * pin, and stops waves, accepts and handshakes between them. A report keeps the reporter, the address, the room and
 * the reason; one reporter keeps one report per address (a unique index), so a new report replaces the old one. An
 * address that no profile has gets the same 204 and stores nothing: the answer never tells whether a wallet uses
 * Tailseek, and a client cannot fill the tables with made-up addresses.
 */
export function safetyRoutes({ db, now, live, hub }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)

  /** The address of another member, null when no profile has it, or the error response. */
  function target(c: Context<AuthEnv>, address: unknown): string | null | Response {
    if (typeof address !== 'string' || !isAddress(address))
      return fail(c, 400, 'bad_request', 'Send address: the Solana address of a member.')
    if (address === c.var.profile.address) return fail(c, 400, 'bad_request', 'This is your own address.')
    return db.query('select 1 from profiles where address = ?').get(address) ? address : null
  }

  app.get(LEGAL_PATHS.privacy, (c) => c.html(PRIVACY_PAGE))
  app.get(LEGAL_PATHS.terms, (c) => c.html(TERMS_PAGE))

  app.post('/blocks', session, async (c) => {
    const address = target(c, (await readJson(c))?.address)
    if (address instanceof Response) return address
    const me = c.var.profile.id
    const added =
      address !== null &&
      db.run('insert or ignore into blocks (blocker_profile_id, blocked_address, created_at) values (?, ?, ?)', [
        me,
        address,
        iso(now()),
      ]).changes > 0
    if (added) live.refresh(me)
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
    if (roomId !== null && !db.query('select 1 from rooms where id = ?').get(roomId))
      return fail(c, 404, 'not_found', 'No room with this ID.')
    if (address !== null)
      db.run(
        `insert into reports (reporter_profile_id, target_address, room_id, reason, created_at) values (?, ?, ?, ?, ?)
         on conflict (reporter_profile_id, target_address)
         do update set room_id = excluded.room_id, reason = excluded.reason, created_at = excluded.created_at`,
        [c.var.profile.id, address, roomId, reason, iso(now())],
      )
    return c.body(null, 204)
  })

  /**
   * Deletes the account in one transaction: the profile with its sessions, waves, reports, blocks, badges, room
   * visits, quest progress and direct message threads of both sides (by cascade), its handshake rows, the cached metrics and picker list of its wallet, its sign-in nonces,
   * and the centers of its open rooms, which close. The quest progress of other people stays, but their rows get a
   * random ID in place of the profile ID. It keeps what other people made about the address (their reports and
   * blocks), so a new sign-in with the same wallet stays blocked. After the commit the user leaves its room, the
   * members of its rooms get `removed`, and its sockets close with `sessionExpired`; a crash there leaves no stored
   * data behind.
   */
  app.delete('/me', session, (c) => {
    const { id, address } = c.var.profile
    const hosted = db.transaction(() => {
      db.run('delete from handshakes where profile_a = ? or profile_b = ?', [id, id])
      db.run('delete from wallet_metrics_cache where address = ?', [address])
      db.run('delete from token_cache where key = ?', [holdingsKey(address)])
      db.run('delete from nonces where address = ?', [address])
      db.run('update quest_credits set other_profile_id = lower(hex(randomblob(16))) where other_profile_id = ?', [id])
      db.run('delete from profiles where id = ?', [id])
      return db
        .query(
          'update rooms set lat = null, lng = null, closed_at = ? where host_profile_id = ? and closed_at is null returning id',
        )
        .all(iso(now()), id) as { id: string }[]
    })()
    live.forget(id)
    for (const room of hosted) live.close(room.id)
    hub.drop(id)
    return c.body(null, 204)
  })

  return app
}
