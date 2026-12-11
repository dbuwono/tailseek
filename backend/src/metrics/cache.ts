import type { Sql } from '../db'
import { iso } from '../http'
import { once } from '../tasks'

export type Cached = ReturnType<typeof createCache>

/**
 * A read-through cache in `token_cache`, with one load in flight per key. Thus many requests for one token or one
 * wallet at once cost one CoinGecko call: the key is claimed before the database read (`once`), so two callers never
 * both miss. A failed load is not cached. Each write deletes the expired rows. The value goes into a `json` column as
 * it is, an object or an array.
 */
export function createCache(db: Sql, now: () => number) {
  const inflight = new Map<string, Promise<unknown>>()

  async function store(entries: [string, unknown][], ttlMs: number) {
    await db`delete from token_cache where expires_at <= ${iso(now())}`
    for (const [key, value] of entries)
      await db`insert into token_cache (key, data, expires_at) values (${key}, ${value}, ${iso(now() + ttlMs)})
               on conflict (key) do update set data = excluded.data, expires_at = excluded.expires_at`
  }

  async function readOrLoad<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const [row] = await db<{ data: T }[]>`
      select data from token_cache where key = ${key} and expires_at > ${iso(now())}`
    if (row) return row.data
    const value = await load()
    await store([[key, value]], ttlMs)
    return value
  }

  /**
   * The keys that miss go to `loadMissing` in one call, and the keys it returns are stored. A key that it leaves out
   * is not cached. A failed load keeps the cached hits and is returned as `failure`, the reason for the misses.
   */
  async function readOrLoadMany<T>(
    keys: string[],
    ttlMs: number,
    loadMissing: (keys: string[]) => Promise<Map<string, T>>,
  ): Promise<{ failure?: unknown; found: Map<string, T> }> {
    const rows = await db<{ key: string; data: T }[]>`
      select key, data from token_cache where key = any(${db.array(keys, 'text')}) and expires_at > ${iso(now())}`
    const found = new Map(rows.map((row) => [row.key, row.data]))
    const missing = keys.filter((key) => !found.has(key))
    if (missing.length === 0) return { found }
    let loaded: Map<string, T>
    try {
      loaded = await loadMissing(missing)
    } catch (failure) {
      return { failure, found }
    }
    await store([...loaded], ttlMs)
    for (const [key, value] of loaded) found.set(key, value)
    return { found }
  }

  const cache = <T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> =>
    once(inflight as Map<string, Promise<T>>, key, () => readOrLoad(key, ttlMs, load))

  /**
   * Many keys in one read and one load of the misses, such as the quotes of a card. Each key is claimed at once, so
   * a key already in flight from another caller is shared, not loaded twice. Each value is the cached or loaded value,
   * or the reason it is missing: a failed load rejects only the keys that missed the cache.
   */
  cache.many = <T>(
    keys: string[],
    ttlMs: number,
    loadMissing: (keys: string[]) => Promise<Map<string, T>>,
  ): Promise<PromiseSettledResult<T>[]> => {
    const shared = inflight as Map<string, Promise<T>>
    const mine = [...new Set(keys.filter((key) => !shared.has(key)))]
    if (mine.length > 0) {
      const batch = readOrLoadMany(mine, ttlMs, loadMissing)
      for (const key of mine)
        once(shared, key, async () => {
          const { failure, found } = await batch
          if (found.has(key)) return found.get(key)!
          throw failure ?? new Error(`no value for ${key}`)
        })
    }
    return Promise.allSettled(keys.map((key) => shared.get(key)!))
  }

  return cache
}
