import { createSolanaRpc } from '@solana/kit'

import { createApp } from './app'
import { createChain } from './chain'
import { openDb } from './db'
import { loadEnv } from './env'
import { createCoinGecko } from './metrics/coingecko'
import { createMetrics } from './metrics/engine'
import { createPulse } from './pulse/pulse'
import { createPriceStream } from './pulse/stream'
import { createLive } from './rooms/live'
import { seedDemo } from './rooms/seed'
import { createMemoCheck } from './social/memo'
import { createHub } from './ws/hub'

const SWEEP_MS = 30_000

const env = loadEnv()
const db = openDb(env.dbPath)
const hub = createHub()
const coingecko = createCoinGecko({ apiKey: env.coingeckoApiKey })
const pulse = createPulse({
  openStream: (events) => createPriceStream({ apiKey: env.coingeckoApiKey, events }),
  poll: coingecko.tokenPrices,
  now: Date.now,
  every: (run, ms) => void setInterval(run, ms),
})
const live = createLive({ db, hub, now: Date.now, pulse })
const chain = createChain(createSolanaRpc(env.mainnetRpcUrl))
const metrics = createMetrics({ db, coingecko, now: Date.now })
const memos = createMemoCheck({ rpcUrl: env.devnetRpcUrl })
const later = (run: () => void, ms: number) => void setTimeout(run, ms)
const app = createApp({ env, db, now: Date.now, chain, metrics, hub, live, memos, later })
if (env.demoSeed)
  try {
    seedDemo({ db, live, metrics, now: Date.now }, env.demoSeed, env.demoSeedFor)
  } catch (error) {
    // A demo must never stop the server: the real rooms serve without it.
    console.error(`demo seed failed: ${error instanceof Error ? error.message : 'unknown'}`)
  }
const server = Bun.serve({ port: env.port, fetch: app.fetch, websocket: hub.websocket })

setInterval(() => {
  Promise.resolve()
    .then(() => metrics.fearGreed())
    .then(live.setFearGreed, (error: unknown) =>
      console.warn(`fear and greed: ${error instanceof Error ? error.message : 'failed'}`),
    )
  try {
    live.sweep()
  } catch (error) {
    console.error(error)
  }
}, SWEEP_MS)

console.log(`Tailseek backend on ${server.url}`)
