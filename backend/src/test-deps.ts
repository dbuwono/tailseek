import type { Deps } from './app'
import { openDb } from './db'
import { loadEnv } from './env'
import { createCoinGecko, type CoinGecko } from './metrics/coingecko'
import { createMetrics } from './metrics/engine'
import { createPulse } from './pulse/pulse'
import { createLive } from './rooms/live'
import { createHub } from './ws/hub'

/**
 * Deps for tests: an in-memory database, the given clock, a chain with no Genesis Token, and metrics from a CoinGecko
 * client whose every call fails unless the test passes its own. The pulse has no price stream and no poll. The memo
 * check finds no devnet transaction unless the test passes its own. `later` drops what it gets unless the test passes its own. Only tests import this file.
 */
export function makeDeps({ coingecko, ...patch }: Partial<Deps> & { now: () => number; coingecko?: CoinGecko }): Deps {
  const db = patch.db ?? openDb(':memory:')
  const failing = createCoinGecko({ apiKey: 'test-key', fetch: async () => new Response('{}', { status: 500 }) })
  const hub = patch.hub ?? createHub({ now: patch.now })
  const pulse = createPulse({
    openStream: () => ({ carry: () => {} }),
    poll: async () => new Map(),
    now: patch.now,
    every: () => {},
  })
  const live = patch.live ?? createLive({ db, hub, now: patch.now, pulse })
  return {
    env: loadEnv({ COINGECKO_API_KEY: 'test-key', PUBLIC_BASE_URL: 'https://api.tailseek.test' }),
    chain: { readIdentity: async () => ({ sgtMint: null, skrName: null }) },
    memos: async () => 'not_found',
    later: () => {},
    metrics: createMetrics({ db, coingecko: coingecko ?? failing, now: patch.now }),
    ...patch,
    db,
    hub,
    live,
  }
}
