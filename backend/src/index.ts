import { createSolanaRpc } from '@solana/kit'

import { createApp } from './app'
import { createChain } from './chain'
import { openDb } from './db'
import { loadEnv } from './env'
import { createLive } from './rooms/live'
import { createHub } from './ws/hub'

const SWEEP_MS = 30_000

const env = loadEnv()
const db = openDb(env.dbPath)
const hub = createHub()
const live = createLive({ db, hub, now: Date.now })
const chain = createChain(createSolanaRpc(env.mainnetRpcUrl))
const app = createApp({ env, db, now: Date.now, chain, hub, live })
const server = Bun.serve({ port: env.port, fetch: app.fetch, websocket: hub.websocket })

setInterval(() => {
  try {
    live.sweep()
  } catch (error) {
    console.error(error)
  }
}, SWEEP_MS)

console.log(`Tailseek backend on ${server.url}`)
