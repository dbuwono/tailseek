import type { NetworkHandshake, NetworkPerson, NetworkResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import type { Sql } from '../db'
import { iso } from '../http'

const MAX_PEOPLE = 500

type Row = {
  room_id: string
  room_name: string
  created_at: Date
  profile_a: string | null
  signature_a: string | null
  signature_b: string | null
  other_id: string
  address: string
  skr_name: string | null
  sgt_mint: string | null
  demo: boolean
}

/** A `demo:<handshake id>` marker (a demo side, or a seeded handshake) is no transaction, so no explorer link. */
const onChain = (signature: string | null) => (signature?.startsWith('demo:') ? null : signature)

/**
 * The network of `me` (spec 4.3, rule 3.2): the people with at least one complete handshake with `me`, minus a block
 * in either direction and minus a deleted profile, newest `metAt` first. With `only`, just that person. `at` is the
 * time the handshake was made, because the row keeps no later time. One query: the other side's profile and the block
 * check come with each handshake row, and a deleted other side (set null) drops out in the join. The rows run newest
 * first, so the last row of a person is its first handshake: `metAt`. Ceiling: it reads every complete handshake of
 * `me`.
 */
export async function networkOf(q: Sql, me: string, only: string | null = null): Promise<NetworkPerson[]> {
  const rows = await q<Row[]>`
    select h.room_id, r.name as room_name, h.created_at, h.profile_a, h.signature_a, h.signature_b,
           o.id as other_id, o.address, o.skr_name, o.sgt_mint, o.demo
    from handshakes h
    join rooms r on r.id = h.room_id
    join profiles o on o.id = case when h.profile_a = ${me} then h.profile_b else h.profile_a end
    join profiles m on m.id = ${me}
    where h.status = 'complete' and (h.profile_a = ${me} or h.profile_b = ${me})
      and (${only}::text is null or o.id = ${only})
      and not exists (
        select 1 from blocks k
        where (k.blocker_profile_id = m.id and k.blocked_address = o.address)
           or (k.blocker_profile_id = o.id and k.blocked_address = m.address))
    order by h.created_at desc, h.id`
  const people = new Map<string, NetworkPerson>()
  for (const row of rows) {
    const mine = row.profile_a === me
    const at = iso(row.created_at)
    let person = people.get(row.other_id)
    if (!person) {
      person = {
        address: row.address,
        skrName: row.skr_name,
        verified: row.sgt_mint !== null,
        demo: row.demo,
        metAt: at,
        handshakes: [],
      }
      people.set(row.other_id, person)
    }
    person.handshakes.push({
      roomId: row.room_id,
      roomName: row.room_name,
      at,
      signature: onChain(mine ? row.signature_a : row.signature_b),
    } satisfies NetworkHandshake)
    person.metAt = at
  }
  return [...people.values()].sort((a, b) => b.metAt.localeCompare(a.metAt) || a.address.localeCompare(b.address))
}

export function networkRoutes({ db, now }: Deps) {
  const app = new Hono<AuthEnv>()

  app.get('/me/network', requireSession(db, now), async (c) => {
    const people = (await networkOf(db, c.var.profile.id)).slice(0, MAX_PEOPLE)
    return c.json({ people } satisfies NetworkResponse)
  })

  return app
}
