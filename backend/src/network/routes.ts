import type { Database } from 'bun:sqlite'
import type { NetworkHandshake, NetworkPerson, NetworkResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { addressOfProfile, isBlocked } from '../social/lookup'

const MAX_PEOPLE = 500

type Row = {
  room_id: string
  room_name: string
  created_at: string
  profile_a: string | null
  profile_b: string | null
  signature_a: string | null
  signature_b: string | null
}

/** A `demo:<handshake id>` marker (a demo side, or a seeded handshake) is no transaction, so no explorer link. */
const onChain = (signature: string | null) => (signature?.startsWith('demo:') ? null : signature)

/**
 * The network of `me` (spec 4.3, rule 3.2): the people with at least one complete handshake with `me`, minus a block
 * in either direction and minus a deleted profile, newest `metAt` first. With `only`, just that person. `at` is the
 * time the handshake was made, because the row keeps no later time. Ceiling: it reads every complete handshake of `me`.
 */
export function networkOf(db: Database, me: string, only: string | null = null): NetworkPerson[] {
  const rows = db
    .query(
      `select h.room_id, r.name as room_name, h.created_at, h.profile_a, h.profile_b, h.signature_a, h.signature_b
       from handshakes h join rooms r on r.id = h.room_id
       where h.status = 'complete' and (h.profile_a = ?1 or h.profile_b = ?1)
         and (?2 is null or h.profile_a = ?2 or h.profile_b = ?2)
       order by h.created_at desc, h.id`,
    )
    .all(me, only) as Row[]
  const people = new Map<string, NetworkPerson | null>()
  for (const row of rows) {
    const mine = row.profile_a === me
    const other = mine ? row.profile_b : row.profile_a
    if (other === null) continue
    let person = people.get(other)
    if (person === undefined) {
      const found = isBlocked(db, me, other)
        ? null
        : (db.query('select skr_name, sgt_mint, demo from profiles where id = ?').get(other) as {
            skr_name: string | null
            sgt_mint: string | null
            demo: number
          } | null)
      person = found && {
        address: addressOfProfile(db, other),
        skrName: found.skr_name,
        verified: found.sgt_mint !== null,
        demo: found.demo === 1,
        metAt: row.created_at,
        handshakes: [],
      }
      people.set(other, person)
    }
    person?.handshakes.push({
      roomId: row.room_id,
      roomName: row.room_name,
      at: row.created_at,
      signature: onChain(mine ? row.signature_a : row.signature_b),
    } satisfies NetworkHandshake)
    if (person) person.metAt = row.created_at // rows run newest first, so the last one is the first handshake
  }
  const list = [...people.values()].filter((person): person is NetworkPerson => person !== null)
  return list.sort((a, b) => b.metAt.localeCompare(a.metAt) || a.address.localeCompare(b.address))
}

export function networkRoutes({ db, now }: Deps) {
  const app = new Hono<AuthEnv>()

  app.get('/me/network', requireSession(db, now), (c) => {
    const people = networkOf(db, c.var.profile.id).slice(0, MAX_PEOPLE)
    return c.json({ people } satisfies NetworkResponse)
  })

  return app
}
