import { isAddress } from '@solana/kit'
import type { LatLng } from '@tailseek/sdk'

import type { FcmAccount } from './push/fcm'

export type Env = {
  coingeckoApiKey: string
  jupiterApiKey: string | null
  publicBaseUrl: string
  mainnetRpcUrl: string
  /** Both builds must use the same cluster so the server can find the app's signed memos. */
  solanaCluster: SolanaCluster
  memoRpcUrl: string
  databaseUrl: string
  port: number
  demoCrew: boolean
  demoSeed: LatLng | null
  demoSeedFor: string | null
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

/** Disable malformed demo configuration so it cannot prevent normal rooms from starting. */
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

/** Disable malformed push configuration without logging the credential or stopping chat. */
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

/** Require the database and market-data credential at startup because the app depends on both. */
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
