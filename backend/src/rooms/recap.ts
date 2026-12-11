import type { Aggregates, RecapResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { toProfile, type ProfileRow } from '../auth/profiles'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, iso } from '../http'
import { networkOf } from '../network/routes'
import { isBlocked } from '../social/lookup'
import { seesOpenFields } from './view'

const TOP_TOKENS = 3

type RoomRow = {
  id: string
  name: string
  description: string | null
  is_public: boolean
  created_at: Date
  closed_at: Date | null
}

/** `GET /rooms/:id/recap` (spec 4.3). Rules 3.3 (no amounts) and 3.5 (blocks win). */
export function recapRoutes({ db, now, live, metrics }: Deps) {
  const app = new Hono<AuthEnv>()

  /**
   * The member with the most complete handshakes in the room: not a Ghost at last, no block with the viewer. The
   * address text columns are `collate "C"`, so the tie order by address is the byte order, the same as the
   * leaderboard's code-unit order for base58.
   */
  async function topHandshaker(roomId: string, viewer: ProfileRow): Promise<RecapResponse['topHandshaker']> {
    const rows = await db<(ProfileRow & { last_preset: 'social' | 'open'; n: number })[]>`
      select p.*, v.last_preset, count(*)::int as n
      from handshakes h join profiles p on p.id in (h.profile_a, h.profile_b)
      join room_visits v on v.profile_id = p.id and v.room_id = h.room_id
      where h.room_id = ${roomId} and h.status = 'complete' and v.last_preset != 'ghost' and p.preset != 'ghost'
      group by p.id, v.last_preset order by n desc, p.address`
    for (const top of rows) {
      if (await isBlocked(db, viewer.id, top.id)) continue
      const { preset, toggles } = toProfile(top)
      // The caller can always see their own name.
      const shown =
        top.id === viewer.id ||
        (seesOpenFields({ preset: top.last_preset }, viewer.sgt_mint !== null) && preset === 'open' && toggles.skrName)
      return { address: top.address, skrName: shown ? top.skr_name : null, handshakes: top.n, demo: top.demo }
    }
    return null
  }

  app.get('/rooms/:id/recap', requireSession(db, now), async (c) => {
    const me = c.var.profile
    const [room] = await db<RoomRow[]>`
      select r.* from rooms r join room_visits v on v.room_id = r.id and v.profile_id = ${me.id}
      where r.id = ${c.req.param('id')}`
    if (!room) return fail(c, 404, 'not_found', 'There is no recap for this room.')

    const past = await live.past(db, room.id)
    const aggregates: Aggregates | undefined = past?.aggregates
    const bag = (aggregates?.sharedBag ?? []).slice(0, TOP_TOKENS)
    const quotes = await metrics.quotes(bag)
    const [{ n: handshakes }] = await db<{ n: number }[]>`
      select count(*)::int as n from handshakes where room_id = ${room.id} and status = 'complete'`

    const network = await networkOf(db, me.id)
    const met = network
      .map((person) => ({ person, n: person.handshakes.filter((h) => h.roomId === room.id).length }))
      .filter(({ n }) => n > 0)
    const top = await topHandshaker(room.id, me)
    // Someone in your network is named by the Contact rule, as in `you.met`, so one person never shows two ways.
    const known = top && network.find((person) => person.address === top.address)
    return c.json({
      room: {
        id: room.id,
        name: room.name,
        description: room.description,
        isPublic: room.is_public,
        createdAt: iso(room.created_at),
        closedAt: room.closed_at && iso(room.closed_at),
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
