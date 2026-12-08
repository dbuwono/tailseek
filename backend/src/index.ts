import { createApp } from './app'
import { openDb } from './db'
import { loadEnv } from './env'

const env = loadEnv()
const app = createApp({ env, db: openDb(env.dbPath), now: Date.now })
const server = Bun.serve({ port: env.port, fetch: app.fetch })

console.log(`Tailseek backend on ${server.url}`)
