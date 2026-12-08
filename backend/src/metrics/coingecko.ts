const BASE_URL = 'https://pro-api.coingecko.com/api/v3'
const TIMEOUT_MS = 8_000
const CALLS_PER_MINUTE = 400
const MINUTE_MS = 60_000
const MAX_PAGES = 10
const PAGE_SIZE = '300'
const CANDLE_DAYS = '365'
const NATIVE_SOL = '11111111111111111111111111111111'

/** The wrapped SOL mint. PnL, trades and transfers name SOL by this mint, so balances use it too. */
export const WSOL = 'So11111111111111111111111111111111111111112'

/**
 * One wallet balance, without the amount: no caller needs it, so it never leaves this module. `coinId` is set for a
 * token that Coingecko lists as a coin, such as SOL.
 */
export type Balance = { address: string; symbol: string; valueUsd: number; priceUsd: number; coinId: string | null }
export type Balances = { totalValueUsd: number; balances: Balance[] }
export type TokenPnl = {
  address: string
  buyCount: number
  sellCount: number
  avgBuyUsd: number | null
  boughtAmount: number
  soldAmount: number
  unrealizedPnlUsd: number | null
}
export type Trade = { at: number; from: string; to: string }
export type Transfer = { at: number; token: string; inbound: boolean }
export type Candle = { at: number; close: number }
export type CoinGecko = ReturnType<typeof createCoinGecko>

/** Coingecko failed, timed out or sent a body of an unknown shape. Routes answer 502 `upstream_error`. */
export class UpstreamError extends Error {
  override name = 'UpstreamError'
}

type Row = Record<string, unknown>
type Options = {
  apiKey: string
  fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

const num = (value: unknown) => Number(value) || 0
const numOrNull = (value: unknown) => (value === null || value === undefined || value === '' ? null : num(value))
const str = (value: unknown) => (typeof value === 'string' ? value : '')

function list(what: string, value: unknown): Row[] {
  if (!Array.isArray(value)) throw new UpstreamError(`${what}: an unknown body shape`)
  return value.filter((row): row is Row => !!row && typeof row === 'object')
}

const attributes = (body: unknown): Row => ((body as { data?: { attributes?: Row } })?.data?.attributes ?? {}) as Row

/**
 * The Coingecko Pro client. It sends at most 400 calls in any 60 seconds and makes the next call wait, under the key's
 * limit of 500. Each call stops after 8 seconds, before the 10-second idle timeout of `Bun.serve`, so the client gets
 * 502 and not a dropped connection. An error message names the call and the status only: never the key, and never
 * the wallet address.
 */
export function createCoinGecko({ apiKey, fetch = globalThis.fetch, now = Date.now, sleep = Bun.sleep }: Options) {
  const sent: number[] = []

  async function slot() {
    for (;;) {
      while (sent.length > 0 && sent[0]! <= now() - MINUTE_MS) sent.shift()
      if (sent.length < CALLS_PER_MINUTE) return void sent.push(now())
      await sleep(sent[0]! + MINUTE_MS - now())
    }
  }

  /** With `optional`, a 404 gives null: the token has no pool or no page, which is data and not a failure. */
  async function get(
    what: string,
    path: string,
    query: Record<string, string> = {},
    optional = false,
  ): Promise<unknown> {
    await slot()
    const url = new URL(BASE_URL + path)
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
    const response = await fetch(url, {
      headers: { accept: 'application/json', 'x-cg-pro-api-key': apiKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw new UpstreamError(`${what}: ${error instanceof Error ? error.name : 'fetch failed'}`)
    })
    if (optional && response.status === 404) return null
    if (!response.ok) throw new UpstreamError(`${what}: HTTP ${response.status}`)
    return response.json().catch(() => {
      throw new UpstreamError(`${what}: the body is not JSON`)
    })
  }

  /** The rows of one time window, at most 10 pages, so one very active wallet cannot spend the credit budget. */
  async function pages(what: string, path: string, from: number, to: number): Promise<Row[]> {
    const rows: Row[] = []
    let cursor: string | null = null
    for (let page = 0; page < MAX_PAGES; page++) {
      const query: Record<string, string> = { from: String(from), to: String(to), per_page: PAGE_SIZE }
      if (cursor) query.cursor = cursor
      const body = (await get(what, path, query)) as { data?: unknown; meta?: { next_cursor?: unknown } }
      rows.push(...list(what, body?.data).map((row) => (row.attributes ?? {}) as Row))
      cursor = typeof body?.meta?.next_cursor === 'string' ? body.meta.next_cursor : null
      if (!cursor) break
    }
    return rows
  }

  return {
    /** The Solana balances of a wallet, at most 50 rows (data gate), and the USD value of the whole wallet. */
    async walletBalances(owner: string): Promise<Balances> {
      const what = 'wallet balances'
      const body = attributes(
        await get(what, `/onchain/wallets/${owner}/balances`, { networks: 'solana', sort: 'value_usd_desc' }),
      )
      const balances = list(what, body.balances).flatMap((row) =>
        typeof row.address === 'string'
          ? [
              {
                address: row.address === NATIVE_SOL ? WSOL : row.address,
                symbol: str(row.symbol),
                valueUsd: num(row.value_usd),
                priceUsd: num(row.price_usd),
                coinId:
                  typeof row.coingecko_coin_id === 'string' && row.coingecko_coin_id ? row.coingecko_coin_id : null,
              },
            ]
          : [],
      )
      return { totalValueUsd: num(body.total_value_usd), balances }
    },

    /** Buy and sell counts, amounts and the average buy price per token, all time, at most 100 tokens (data gate). */
    async walletPnl(owner: string): Promise<TokenPnl[]> {
      const what = 'wallet PnL'
      const body = attributes(await get(what, `/onchain/wallets/${owner}/pnl`, { networks: 'solana' }))
      return list(what, body.token_stats).map((row) => ({
        address: str(row.address),
        buyCount: num(row.total_buy_count),
        sellCount: num(row.total_sell_count),
        avgBuyUsd: numOrNull(row.average_buy_price_usd),
        boughtAmount: num(row.total_buy_token_amount),
        soldAmount: num(row.total_sell_token_amount),
        unrealizedPnlUsd: numOrNull(row.unrealized_pnl_usd),
      }))
    },

    /** The swaps of one window of 30 days or less, in seconds. A route split gives several rows: keep them all. */
    async walletTrades(owner: string, from: number, to: number): Promise<Trade[]> {
      const rows = await pages('wallet trades', `/onchain/networks/solana/wallets/${owner}/trades`, from, to)
      return rows.map((row) => ({
        at: Date.parse(str(row.block_timestamp)),
        from: str(row.from_token_address),
        to: str(row.to_token_address),
      }))
    },

    /** The token transfers of one window of 30 days or less. Native SOL transfers are not in this endpoint. */
    async walletTransfers(owner: string, from: number, to: number): Promise<Transfer[]> {
      const rows = await pages('wallet transfers', `/onchain/networks/solana/wallets/${owner}/transfers`, from, to)
      return rows.map((row) => ({
        at: Date.parse(str(row.block_timestamp)),
        token: str(row.token_address),
        inbound: row.direction === 'in',
      }))
    },

    /**
     * The daily USD close of the last 365 days, oldest first, from the most liquid pool. A token without a pool gives
     * no candles. The pool can be new, so the candles can start late: the caller checks the first day.
     */
    async tokenOhlcvDay(token: string): Promise<Candle[]> {
      const what = 'token OHLCV'
      const query = { limit: CANDLE_DAYS, currency: 'usd' }
      const found = await get(what, `/onchain/networks/solana/tokens/${token}/ohlcv/day`, query, true)
      if (found === null) return []
      const body = attributes(found)
      if (!Array.isArray(body.ohlcv_list)) throw new UpstreamError(`${what}: an unknown body shape`)
      return body.ohlcv_list
        .flatMap((row: unknown) => (Array.isArray(row) ? [{ at: num(row[0]) * 1000, close: num(row[4]) }] : []))
        .sort((a, b) => a.at - b.at)
    },

    /** The daily USD price of a listed coin for the last 365 days, oldest first: all markets, not one pool. */
    async coinDailyCloses(coinId: string): Promise<Candle[]> {
      const what = 'coin chart'
      const query = { vs_currency: 'usd', days: CANDLE_DAYS, interval: 'daily' }
      const found = await get(what, `/coins/${encodeURIComponent(coinId)}/market_chart`, query, true)
      if (found === null) return []
      const prices = (found as { prices?: unknown }).prices
      if (!Array.isArray(prices)) throw new UpstreamError(`${what}: an unknown body shape`)
      return prices
        .flatMap((row: unknown) => (Array.isArray(row) ? [{ at: num(row[0]), close: num(row[1]) }] : []))
        .sort((a, b) => a.at - b.at)
    },

    async tokenInfo(token: string): Promise<{ categories: string[] }> {
      const found = await get('token info', `/onchain/networks/solana/tokens/${token}/info`, {}, true)
      const body = attributes(found)
      const categories = Array.isArray(body.categories)
        ? body.categories.filter((item) => typeof item === 'string')
        : []
      return { categories }
    },

    async global(): Promise<{ fearGreed: number | null }> {
      const body = (await get('global', '/global')) as { data?: { fear_and_greed_index?: { value?: unknown } } }
      return { fearGreed: numOrNull(body?.data?.fear_and_greed_index?.value) }
    },
  }
}
