import type { Sql } from '../db'

/** The address of a profile that exists. */
export async function addressOfProfile(q: Sql, profileId: string): Promise<string> {
  const [row] = await q<{ address: string }[]>`select address from profiles where id = ${profileId}`
  return row!.address
}

/** True when either profile blocked the address of the other. A missing profile (null or deleted) is never blocked. */
export async function isBlocked(q: Sql, a: string | null, b: string | null): Promise<boolean> {
  const rows = await q`
    select 1 from blocks k join profiles p on p.id = ${a} join profiles q on q.id = ${b}
    where (k.blocker_profile_id = p.id and k.blocked_address = q.address)
       or (k.blocker_profile_id = q.id and k.blocked_address = p.address)
    limit 1`
  return rows.length > 0
}
