const BASE_URL = 'https://pro-api.coingecko.com/api/v3'
const TIMEOUT_MS = 8_000

/** One wallet balance, without the amount: no caller needs it, so it never leaves this module. */
export type Balance = { address: string; symbol: string; valueUsd: number }
export type Candle = { at: number; close: number }
export type CoinGecko = ReturnType<typeof createCoinGecko>

/** Coingecko failed, timed out or sent a body of an unknown shape. Routes answer 502 `upstream_error`. */
export class UpstreamError extends Error {
  override name = 'UpstreamError'
}

type Options = { apiKey: string; fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response> }

/**
 * The Coingecko Pro client. Each call stops after 8 seconds, before the 10-second idle timeout of `Bun.serve`, so the
 * client gets 502 and not a dropped connection. An error message names the call and the status only:
 * never the key, and never the wallet address.
 */
export function createCoinGecko({ apiKey, fetch = globalThis.fetch }: Options) {
  async function get(what: string, path: string, query: Record<string, string>): Promise<unknown> {
    const url = new URL(BASE_URL + path)
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
    const response = await fetch(url, {
      headers: { accept: 'application/json', 'x-cg-pro-api-key': apiKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw new UpstreamError(`${what}: ${error instanceof Error ? error.name : 'fetch failed'}`)
    })
    if (!response.ok) throw new UpstreamError(`${what}: HTTP ${response.status}`)
    return response.json().catch(() => {
      throw new UpstreamError(`${what}: the body is not JSON`)
    })
  }

  return {
    /** The Solana balances of a wallet, at most 50 rows (data gate). A token without a USD value counts as 0. */
    async walletBalances(owner: string): Promise<Balance[]> {
      const what = 'wallet balances'
      const body = await get(what, `/onchain/wallets/${owner}/balances`, { networks: 'solana', sort: 'value_usd_desc' })
      const rows = (body as { data?: { attributes?: { balances?: unknown } } })?.data?.attributes?.balances
      if (!Array.isArray(rows)) throw new UpstreamError(`${what}: no balances in the body`)
      return rows.flatMap((row: Record<string, unknown>) =>
        typeof row?.address === 'string'
          ? [{ address: row.address, symbol: String(row.symbol ?? ''), valueUsd: Number(row.value_usd) || 0 }]
          : [],
      )
    },
  }
}
