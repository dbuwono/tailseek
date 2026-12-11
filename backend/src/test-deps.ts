import type { Deps } from './app'
import { loadEnv } from './env'
import { createCoinGecko, type CoinGecko } from './metrics/coingecko'
import { createMetrics } from './metrics/engine'
import { createJupiter } from './pay/jupiter'
import { createPulse } from './pulse/pulse'
import { createLive } from './rooms/live'
import { createTasks } from './tasks'
import { testDb, track } from './test-db'
import { createHub } from './ws/hub'

/**
 * Deps for tests: the shared test database of the preload (emptied before each test), the given clock, a chain with
 * no Genesis Token, and metrics from a CoinGecko client whose every call fails unless the test passes its own. The
 * pulse has no price stream and no poll. The memo check finds no devnet transaction unless the test passes its own.
 * `later` drops what it gets unless the test passes its own. Jupiter fails every call and the wallet
 * read throws, unless the test passes its own `pay`. The `Tasks` is tracked, so the preload stops and awaits
 * its work after the test. Only tests import this file.
 */
export function makeDeps({ coingecko, ...patch }: Partial<Deps> & { now: () => number; coingecko?: CoinGecko }): Deps {
  const { db, write } = testDb
  const tasks = track(patch.tasks ?? createTasks())
  const failing = createCoinGecko({ apiKey: 'test-key', fetch: async () => new Response('{}', { status: 500 }) })
  const hub = patch.hub ?? createHub({ now: patch.now })
  const pulse = createPulse({
    openStream: () => ({ carry: () => {} }),
    poll: async () => new Map(),
    now: patch.now,
    every: () => {},
  })
  const live = patch.live ?? createLive({ db, hub, now: patch.now, pulse, tasks })
  return {
    env: loadEnv({
      COINGECKO_API_KEY: 'test-key',
      PUBLIC_BASE_URL: 'https://api.tailseek.test',
      DATABASE_URL: 'postgres://unused/tailseek_test',
    }),
    chain: { readIdentity: async () => ({ sgtMint: null, skrName: null }) },
    memos: async () => 'not_found',
    push: { dm() {}, wave() {}, waveApproved() {}, waveAccepted() {}, handshake() {} },
    pay: {
      jupiter: createJupiter({ apiKey: null, fetch: async () => new Response('{}', { status: 500 }) }),
      wallet: async () => {
        throw new Error('no chain in tests')
      },
    },
    later: () => {},
    metrics: createMetrics({ db, write, coingecko: coingecko ?? failing, now: patch.now, tasks }),
    ...patch,
    db,
    write,
    tasks,
    hub,
    live,
  }
}
