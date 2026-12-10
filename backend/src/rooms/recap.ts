import type { Aggregates, RecapResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { toProfile, type ProfileRow } from '../auth/profiles'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail } from '../http'
import { networkOf } from '../network/routes'
import { isBlocked } from '../social/lookup'
import { seesOpenFields } from './view'

const TOP_TOKENS = 3

type RoomRow = {
  id: string
  name: string
  description: string | null
  is_public: number
  created_at: string
  closed_at: string | null
}

/** `GET /rooms/:id/recap` (spec 4.3). Rules 3.3 (no amounts) and 3.5 (blocks win). */
export function recapRoutes({ db, now, live, metrics }: Deps) {
  const app = new Hono<AuthEnv>()

  /** The member with the most complete handshakes in the room: not a Ghost at last, no block with the viewer. */
  function topHandshaker(roomId: string, viewer: ProfileRow): RecapResponse['topHandshaker'] {
    const rows = db
      .query(
        `select p.*, v.last_preset, count(*) as n
         from handshakes h join profiles p on p.id in (h.profile_a, h.profile_b)
         join room_visits v on v.profile_id = p.id and v.room_id = h.room_id
         where h.room_id = ? and h.status = 'complete' and v.last_preset != 'ghost' and p.preset != 'ghost'
         group by p.id order by n desc, p.address`,
      )
      .all(roomId) as (ProfileRow & { last_preset: 'social' | 'open'; n: number })[]
    // ponytail: address order here is SQLite's byte order, the same as the leaderboard's code-unit order for base58
    const top = rows.find((row) => !isBlocked(db, viewer.id, row.id))
    if (!top) return null
    const { preset, toggles } = toProfile(top)
    const shown =
      seesOpenFields({ preset: top.last_preset }, viewer.sgt_mint !== null) && preset === 'open' && toggles.skrName
    return { address: top.address, skrName: shown ? top.skr_name : null, handshakes: top.n, demo: top.demo === 1 }
  }

  app.get('/rooms/:id/recap', requireSession(db, now), async (c) => {
    const me = c.var.profile
    const room = db
      .query(`select r.* from rooms r join room_visits v on v.room_id = r.id and v.profile_id = ? where r.id = ?`)
      .get(me.id, c.req.param('id')) as RoomRow | null
    if (!room) return fail(c, 404, 'not_found', 'There is no recap for this room.')

    const past = live.past(room.id)
    const aggregates: Aggregates | undefined = past?.aggregates
    const bag = (aggregates?.sharedBag ?? []).slice(0, TOP_TOKENS)
    const quotes = await metrics.quotes(bag)
    const { n: handshakes } = db
      .query("select count(*) as n from handshakes where room_id = ? and status = 'complete'")
      .get(room.id) as { n: number }

    const network = networkOf(db, me.id)
    const met = network
      .map((person) => ({ person, n: person.handshakes.filter((h) => h.roomId === room.id).length }))
      .filter(({ n }) => n > 0)
    const top = topHandshaker(room.id, me)
    // Someone in your network is named by the Contact rule, as in `you.met`, so one person never shows two ways.
    const known = top && network.find((person) => person.address === top.address)
    return c.json({
      room: {
        id: room.id,
        name: room.name,
        description: room.description,
        isPublic: room.is_public === 1,
        createdAt: room.created_at,
        closedAt: room.closed_at,
      },
      peakMembers: aggregates?.memberCount ?? 0,
      handshakes,
      topTokens: bag.map((token) => ({ ...token, quote: quotes.find((q) => q.token === token.token) ?? null })),
      roomPnlPct: aggregates?.roomPnlPct ?? null,
      pulsePct: aggregates?.pulsePct ?? null,
      topHandshaker: top && (known ? { ...top, skrName: known.skrName } : top),
      you: {
        handshakes: met.reduce((sum, { n }) => sum + n, 0),
        met: met.map(({ person }) => ({
          address: person.address,
          skrName: person.skrName,
          verified: person.verified,
          demo: person.demo,
        })),
      },
    } satisfies RecapResponse)
  })

  return app
}
