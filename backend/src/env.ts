import { isAddress } from '@solana/kit'
import type { LatLng } from '@tailseek/sdk'

import type { FcmAccount } from './push/fcm'

export type Env = {
  coingeckoApiKey: string
  /** Jupiter's key (`x-api-key`), or null: then the keyless limit of 0.5 requests per second applies. */
  jupiterApiKey: string | null
  publicBaseUrl: string
  mainnetRpcUrl: string
  /** The cluster the handshake memos go on; the app build must use the same one. */
  solanaCluster: SolanaCluster
  /** The RPC the memo check reads, on `solanaCluster`. */
  memoRpcUrl: string
  databaseUrl: string
  port: number
  demoCrew: boolean
  /** The point the demo rooms are seeded around, only with `DEMO_CREW=1`. */
  demoSeed: LatLng | null
  /** The address of the profile that the seed connects to demo people. */
  demoSeedFor: string | null
  /** The Firebase service account that sends pushes, or null: then no push goes out. */
  fcm: FcmAccount | null
}

export type SolanaCluster = 'mainnet' | 'devnet'

const PUBLIC_RPC: Record<SolanaCluster, string> = {
  mainnet: 'https://api.mainnet-beta.solana.com',
  devnet: 'https://api.devnet.solana.com',
}

/** Unset is devnet; any other value stops the server at startup, so a typo never checks memos on the wrong chain. */
function solanaCluster(value: string | undefined): SolanaCluster {
  if (!value || value === 'devnet') return 'devnet'
  if (value === 'mainnet') return 'mainnet'
  throw new Error('SOLANA_CLUSTER must be mainnet or devnet.')
}

/**
 * `SOLANA_MEMO_RPC_URL`, else the RPC already set for that cluster (`SOLANA_MAINNET_RPC_URL` or the older
 * `SOLANA_DEVNET_RPC_URL`), else its public RPC.
 */
function memoRpcUrl(source: Record<string, string | undefined>, cluster: SolanaCluster): string {
  const own = cluster === 'mainnet' ? source.SOLANA_MAINNET_RPC_URL : source.SOLANA_DEVNET_RPC_URL
  return source.SOLANA_MEMO_RPC_URL || own || PUBLIC_RPC[cluster]
}

/** The SIWS domain and URI come from this URL, so a value without http or https stops the server at startup. */
function baseUrl(value: string): string {
  const url = URL.parse(value)
  if (!url || !['http:', 'https:'].includes(url.protocol))
    throw new Error(`PUBLIC_BASE_URL must be an http or https URL.`)
  return value
}

/**
 * The seed point: `<lat>,<lng>` in range, and an address in `DEMO_SEED_FOR` if set. A bad value only warns and turns
 * the seed off, because a demo must never stop the server.
 */
function seedPoint(value: string, forAddress: string | undefined): LatLng | null {
  const [lat, lng, ...rest] = value.split(',').map((part) => (part.trim() === '' ? NaN : Number(part)))
  if (rest.length > 0 || !(Math.abs(lat!) <= 90) || !(Math.abs(lng!) <= 180)) {
    console.warn('DEMO_SEED must be <lat>,<lng>, such as -6.2,106.8166. The demo seed is off.')
    return null
  }
  if (forAddress && !isAddress(forAddress)) {
    console.warn('DEMO_SEED_FOR must be a wallet address. The demo seed is off.')
    return null
  }
  return { lat: lat!, lng: lng! }
}

/**
 * The service account in `FCM_SERVICE_ACCOUNT`: the base64 of the JSON key file. A bad value only warns and turns
 * push off, because a push must never stop the chat. The warning never shows the value.
 */
function fcmAccount(value: string): FcmAccount | null {
  try {
    const key: unknown = JSON.parse(Buffer.from(value, 'base64').toString())
    const { project_id, client_email, private_key } = key as Record<string, unknown>
    if (
      typeof project_id === 'string' &&
      /^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(project_id) &&
      typeof client_email === 'string' &&
      client_email.includes('@') &&
      typeof private_key === 'string' &&
      private_key.includes('-----BEGIN PRIVATE KEY-----')
    )
      return { projectId: project_id, clientEmail: client_email, privateKey: private_key }
  } catch {}
  console.warn('FCM_SERVICE_ACCOUNT must be the base64 of a Firebase service account key file. Push is off.')
  return null
}

/**
 * Reads the environment once at startup. An empty value counts as unset. The CoinGecko key and the database URL have
 * no default: no metric works without the key, and no route works without the database.
 * The RPC defaults are the public Solana endpoints; the host sets better ones. `DEMO_SEED` counts only with
 * `DEMO_CREW=1`, and a bad one only warns.
 */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const coingeckoApiKey = source.COINGECKO_API_KEY
  if (!coingeckoApiKey) throw new Error('COINGECKO_API_KEY is missing. Put it in backend/.env.')
  const databaseUrl = source.DATABASE_URL
  if (!databaseUrl) throw new Error('DATABASE_URL is missing: a postgres:// URL. Put it in backend/.env.')
  const port = Number(source.PORT || 8787)
  const demoCrew = source.DEMO_CREW === '1'
  const cluster = solanaCluster(source.SOLANA_CLUSTER)
  return {
    coingeckoApiKey,
    jupiterApiKey: source.JUPITER_API_KEY || null,
    publicBaseUrl: baseUrl(source.PUBLIC_BASE_URL || `http://localhost:${port}`),
    mainnetRpcUrl: source.SOLANA_MAINNET_RPC_URL || PUBLIC_RPC.mainnet,
    solanaCluster: cluster,
    memoRpcUrl: memoRpcUrl(source, cluster),
    databaseUrl,
    port,
    demoCrew,
    demoSeed: demoCrew && source.DEMO_SEED ? seedPoint(source.DEMO_SEED, source.DEMO_SEED_FOR) : null,
    demoSeedFor: source.DEMO_SEED_FOR || null,
    fcm: source.FCM_SERVICE_ACCOUNT ? fcmAccount(source.FCM_SERVICE_ACCOUNT) : null,
  }
}
