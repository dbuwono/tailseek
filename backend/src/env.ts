export type Env = {
  coingeckoApiKey: string
  publicBaseUrl: string
  mainnetRpcUrl: string
  devnetRpcUrl: string
  devnetTipMint: string | null
  dbPath: string
  port: number
  demoCrew: boolean
}

/** The SIWS domain and URI come from this URL, so a value without http or https stops the server at startup. */
function baseUrl(value: string): string {
  const url = URL.parse(value)
  if (!url || !['http:', 'https:'].includes(url.protocol))
    throw new Error(`PUBLIC_BASE_URL must be an http or https URL.`)
  return value
}

/**
 * Reads the environment once at startup. An empty value counts as unset. Only the CoinGecko key has no default, because no metric works without it.
 * The RPC defaults are the public Solana endpoints; the host sets better ones.
 */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const coingeckoApiKey = source.COINGECKO_API_KEY
  if (!coingeckoApiKey) throw new Error('COINGECKO_API_KEY is missing. Put it in backend/.env.')
  const port = Number(source.PORT || 8787)
  return {
    coingeckoApiKey,
    publicBaseUrl: baseUrl(source.PUBLIC_BASE_URL || `http://localhost:${port}`),
    mainnetRpcUrl: source.SOLANA_MAINNET_RPC_URL || 'https://api.mainnet-beta.solana.com',
    devnetRpcUrl: source.SOLANA_DEVNET_RPC_URL || 'https://api.devnet.solana.com',
    devnetTipMint: source.DEVNET_TIP_MINT || null,
    dbPath: source.DB_PATH || './data/tailseek.db',
    port,
    demoCrew: source.DEMO_CREW === '1',
  }
}
