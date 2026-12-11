import { createSolanaRpc } from '@solana/kit'

import { createApp } from './app'
import { createChain } from './chain'
import { createDb, migrate } from './db'
import { loadEnv } from './env'
import { createCoinGecko } from './metrics/coingecko'
import { createMetrics } from './metrics/engine'
import { createJupiter } from './pay/jupiter'
import { createWalletReader } from './pay/wallet'
import { createPulse } from './pulse/pulse'
import { createPush, loadFcm } from './push/fcm'
import { createPriceStream } from './pulse/stream'
import { createLive } from './rooms/live'
import { seedDemo } from './rooms/seed'
import { createMemoCheck } from './social/memo'
import { createTasks } from './tasks'
import { createHub } from './ws/hub'

/**
 * The server. The schema is migrated before it listens. The sweep and Fear & Greed run through `tasks.every`: the next
 * run starts when the last one ends, so two sweeps never overlap, and a failed run is logged and the next one runs. A
 * failed demo seed is logged and the server starts anyway: a demo must never stop the real rooms.
 */
const SWEEP_MS = 30_000

const env = loadEnv()
const { db, write } = createDb(env.databaseUrl)
await migrate(db)
const tasks = createTasks()
const hub = createHub()
const coingecko = createCoinGecko({ apiKey: env.coingeckoApiKey })
const pulse = createPulse({
  openStream: (events) => createPriceStream({ apiKey: env.coingeckoApiKey, events }),
  poll: coingecko.tokenPrices,
  now: Date.now,
  every: (run, ms) => void setInterval(run, ms),
})
const live = createLive({ db, hub, now: Date.now, pulse, tasks })
const mainnet = createSolanaRpc(env.mainnetRpcUrl)
const chain = createChain(mainnet)
const pay = { jupiter: createJupiter({ apiKey: env.jupiterApiKey }), wallet: createWalletReader(mainnet) }
const metrics = createMetrics({ db, write, coingecko, now: Date.now, tasks })
const memos = createMemoCheck({ rpcUrl: env.devnetRpcUrl })
const later = (run: () => Promise<void>, ms: number) => tasks.later('timer', ms, run)
const fcm = await loadFcm(env.fcm)
const push = createPush({ sender: fcm, db, write, tasks, now: Date.now })
const app = createApp({ env, db, write, tasks, now: Date.now, chain, metrics, hub, live, memos, later, push, pay })
if (env.demoSeed)
  await seedDemo({ db, write, live, metrics, now: Date.now }, env.demoSeed, env.demoSeedFor).catch((error: unknown) =>
    console.error(`demo seed failed: ${error instanceof Error ? error.message : 'unknown'}`),
  )
const server = Bun.serve({ port: env.port, fetch: app.fetch, websocket: hub.websocket })

tasks.every('sweep', SWEEP_MS, () => live.sweep(write))
tasks.every('fear and greed', SWEEP_MS, async () => live.setFearGreed(await metrics.fearGreed()))

console.log(`Tailseek backend on ${server.url}${fcm ? '' : ' (push off)'}`)
