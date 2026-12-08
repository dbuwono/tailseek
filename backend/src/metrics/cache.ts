import type { Database } from 'bun:sqlite'

import { iso } from '../http'

export type Cached = ReturnType<typeof createCache>

/**
 * A read-through cache in `token_cache`, with one load in flight per key. Thus many requests for one token or one
 * wallet at once cost one Coingecko call. A failed load is not cached. Each write deletes the expired rows.
 */
export function createCache(db: Database, now: () => number) {
  const inflight = new Map<string, Promise<unknown>>()

  async function loadAndStore<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const value = await load()
    db.run('delete from token_cache where expires_at <= ?', [iso(now())])
    db.run(
      'insert into token_cache (key, data, expires_at) values (?, ?, ?) on conflict (key) do update set data = excluded.data, expires_at = excluded.expires_at',
      [key, JSON.stringify(value), iso(now() + ttlMs)],
    )
    return value
  }

  return <T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> => {
    const row = db.query('select data from token_cache where key = ? and expires_at > ?').get(key, iso(now())) as {
      data: string
    } | null
    if (row) return Promise.resolve(JSON.parse(row.data) as T)
    const running = (inflight.get(key) ??
      loadAndStore(key, ttlMs, load).finally(() => inflight.delete(key))) as Promise<T>
    inflight.set(key, running)
    return running
  }
}
