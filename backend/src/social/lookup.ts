import type { Database } from 'bun:sqlite'

/** The address of a profile that exists. */
export const addressOfProfile = (db: Database, profileId: string) =>
  (db.query('select address from profiles where id = ?').get(profileId) as { address: string }).address

/** True when the two profiles have at least one complete handshake: the handshake half of the network rule. */
export const haveMet = (db: Database, a: string, b: string) =>
  db
    .query(
      `select 1 from handshakes where status = 'complete'
       and ((profile_a = ?1 and profile_b = ?2) or (profile_a = ?2 and profile_b = ?1)) limit 1`,
    )
    .get(a, b) !== null

/** True when either profile blocked the address of the other. A missing profile (null or deleted) is never blocked. */
export const isBlocked = (db: Database, a: string | null, b: string | null) =>
  db
    .query(
      `select 1 from blocks k join profiles p on p.id = ? join profiles q on q.id = ?
       where (k.blocker_profile_id = p.id and k.blocked_address = q.address)
          or (k.blocker_profile_id = q.id and k.blocked_address = p.address)`,
    )
    .get(a, b) !== null
