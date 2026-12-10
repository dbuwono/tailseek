import type { ProfileView } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { toProfile, type ProfileRow } from '../auth/profiles'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, iso } from '../http'
import { networkOf } from '../network/routes'
import { seesOpenFields } from '../rooms/view'
import { createQuests } from '../quests/quests'
import { cardOf } from './card'
import { isBlocked } from './lookup'

const MAX_EVENTS = 20

/**
 * `GET /profiles/:address` (spec 4.3). Rules 3.1 (card), 3.2 (network), 3.3 (no amounts) and 3.5 (blocks win). The
 * wallet badges that ready metrics earn are written in a `write` before the card shows them.
 */
export function profileRoutes(deps: Deps) {
  const { db, write, now, metrics } = deps
  const app = new Hono<AuthEnv>()
  const quests = createQuests(deps)

  app.get('/profiles/:address', requireSession(db, now), async (c) => {
    const me = c.var.profile
    const [row] = await db<ProfileRow[]>`select * from profiles where address = ${c.req.param('address')}`
    if (!row || row.id === me.id || (await isBlocked(db, me.id, row.id)))
      return fail(c, 404, 'not_found', 'There is no profile with this address.')

    const [person] = await networkOf(db, me.id, row.id)
    const [{ connections }] = await db<{ connections: number }[]>`
      select count(distinct case when profile_a = ${row.id} then profile_b else profile_a end)::int as connections
      from handshakes where status = 'complete' and (profile_a = ${row.id} or profile_b = ${row.id})`
    const { preset, toggles } = toProfile(row)
    const view: ProfileView = {
      address: row.address,
      verified: row.sgt_mint !== null,
      demo: row.demo,
      skrName: person
        ? person.skrName
        : seesOpenFields({ preset }, me.sgt_mint !== null) && toggles.skrName
          ? row.skr_name
          : null,
      connections,
      inNetwork: !!person,
      card: null,
      sharedTokens: [],
      events: [],
      handshakes: person?.handshakes ?? [],
      quotes: [],
    }
    if (!person) return c.json(view)

    view.events = (
      await db<{ roomId: string; roomName: string; closed_at: Date }[]>`
        select r.id as "roomId", r.name as "roomName", r.closed_at
        from room_visits v join rooms r on r.id = v.room_id
        where v.profile_id = ${row.id} and v.last_preset != 'ghost' and r.is_public and r.closed_at is not null
        order by r.closed_at desc, r.id limit ${MAX_EVENTS}`
    ).map(({ roomId, roomName, closed_at }) => ({ roomId, roomName, at: iso(closed_at) }))

    const read = await metrics.read(row.address)
    if (read.status === 'pending' && preset !== 'ghost' && toggles.token) metrics.start(row.address)
    const badges = await quests.badges(row.id, read.status, read.metrics?.holdings ?? [])
    view.card = cardOf(row, read, badges)
    const shown =
      view.card?.holdings.flatMap(({ token, symbol }) => (token ? [{ token, symbol: symbol ?? '' }] : [])) ?? []
    if (shown.length > 0) {
      const mine = await metrics.holdings(me.address).catch(() => [])
      const mineSet = new Set(mine.map((holding) => holding.token))
      view.sharedTokens = shown.filter(({ token }) => mineSet.has(token)).map(({ token }) => token)
      view.quotes = await metrics.quotes(shown)
    }
    return c.json(view)
  })

  return app
}
