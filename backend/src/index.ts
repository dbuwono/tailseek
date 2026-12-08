import { createSolanaRpc } from '@solana/kit'

import { createApp } from './app'
import { createChain } from './chain'
import { openDb } from './db'
import { loadEnv } from './env'

const env = loadEnv()
const chain = createChain(createSolanaRpc(env.mainnetRpcUrl))
const app = createApp({ env, db: openDb(env.dbPath), now: Date.now, chain })
const server = Bun.serve({ port: env.port, fetch: app.fetch })

console.log(`Tailseek backend on ${server.url}`)
