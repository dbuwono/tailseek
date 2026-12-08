import type { Deps } from './app'
import { openDb } from './db'
import { loadEnv } from './env'
import { createCoinGecko } from './metrics/coingecko'
import { createLive } from './rooms/live'
import { createHub } from './ws/hub'

/**
 * Deps for tests: an in-memory database, the given clock, a chain with no Genesis Token, and a CoinGecko client whose
 * every call fails unless the test passes its own. Only tests import this file.
 */
export function makeDeps(patch: Partial<Deps> & { now: () => number }): Deps {
  const db = patch.db ?? openDb(':memory:')
  const hub = patch.hub ?? createHub({ now: patch.now })
  const live = patch.live ?? createLive({ db, hub, now: patch.now })
  return {
    env: loadEnv({ COINGECKO_API_KEY: 'test-key', PUBLIC_BASE_URL: 'https://api.tailseek.test' }),
    chain: { readIdentity: async () => ({ sgtMint: null, skrName: null }) },
    coingecko: createCoinGecko({ apiKey: 'test-key', fetch: async () => new Response('{}', { status: 500 }) }),
    ...patch,
    db,
    hub,
    live,
  }
}
