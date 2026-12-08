import type { Deps } from './app'
import { openDb } from './db'
import { loadEnv } from './env'
import { createLive } from './rooms/live'
import { createHub } from './ws/hub'

/**
 * Deps for tests: an in-memory database, the given clock, a chain with no Genesis Token. Only tests import this file.
 */
export function makeDeps(patch: Partial<Deps> & { now: () => number }): Deps {
  const db = patch.db ?? openDb(':memory:')
  const hub = patch.hub ?? createHub()
  const live = patch.live ?? createLive({ db, hub, now: patch.now })
  return {
    env: loadEnv({ COINGECKO_API_KEY: 'test-key', PUBLIC_BASE_URL: 'https://api.tailseek.test' }),
    chain: { readIdentity: async () => ({ sgtMint: null, skrName: null }) },
    ...patch,
    db,
    hub,
    live,
  }
}
