/**
 * Deletes every demo row: the demo profiles and seeded rooms and every row tied to them (contacts, handshakes, waves,
 * DMs, visits, snapshots, badges, quest progress, blocks, reports), then prints the count per table. A real user's own
 * rows stay, and so does a real host's demo crew room. Unset `DEMO_SEED` and redeploy first, or the next boot seeds again. Inside
 * the container, where `DB_PATH` names the database:
 *
 *   bun backend/scripts/demo-wipe.ts
 */
import { openDb } from '../src/db'
import { wipeDemo } from '../src/rooms/seed'

const path = process.env.DB_PATH || './data/tailseek.db'
console.log(`Wiping demo data from ${path}`)
for (const [table, count] of Object.entries(wipeDemo(openDb(path)))) console.log(`${table.padEnd(21)} ${count}`)
if (process.env.DEMO_CREW === '1' && process.env.DEMO_SEED)
  console.warn('DEMO_SEED is still set: the next restart seeds again.')
