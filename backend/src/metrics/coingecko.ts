import type { ChartRange, TokenChartResponse, TokenMarket } from '@tailseek/sdk'

const BASE_URL = 'https://pro-api.coingecko.com/api/v3'
const TIMEOUT_MS = 8_000
const CALLS_PER_MINUTE = 400
const BACKGROUND_PER_MINUTE = 350
const INTERACTIVE_WAIT_MS = 1_000
const MINUTE_MS = 60_000
const MAX_PAGES = 10
const PAGE_SIZE = '300'
const CANDLE_DAYS = '365'
const PRICE_BATCH = 100
const INFO_BATCH = 50
const NATIVE_SOL = '11111111111111111111111111111111'

/** The wrapped SOL mint. PnL, trades and transfers name SOL by this mint, so balances use it too. */
export const WSOL = 'So11111111111111111111111111111111111111112'

/**
 * One wallet balance, without the amount: no caller needs it, so it never leaves this module. `coinId` is set for a
 * token that CoinGecko lists as a coin, such as SOL.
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
/**
 * The rows of one scan window. `truncated` is true when rows are missing: the window had more than 10 pages, or a row
 * had no valid time.
 */
export type Window<T> = { rows: T[]; truncated: boolean }
/**
 * One swap row. `toAmount` is in whole tokens of `to` (the decimals already applied) and `toPriceUsd` is USD per whole
 * token, so their product is the USD paid (checked on public BONK trade rows, 5 decimals, in SOL and USDC pools).
 */
export type Trade = { at: number; from: string; to: string; toAmount: number; toPriceUsd: number }
export type Transfer = { at: number; token: string; inbound: boolean }
export type Candle = { at: number; close: number }
/** One token as CoinGecko shows it. `symbol` is empty when CoinGecko does not know the token. */
export type Quote = { symbol: string; imageUrl: string | null; priceUsd: number | null; change24hPct: number | null }
/** `coinId` picks the chart source: a listed coin draws all markets, not one pool. */
export type Market = { coinId: string | null; market: TokenMarket | null }
export type Series = Pick<TokenChartResponse, 'points' | 'source'>
export type CoinGecko = ReturnType<typeof createCoinGecko>

const HOUR_MS = 3_600_000
const SERIES_POINTS = 200
/** Pool candles sized to cover the same time as the coin chart of each range. */
const SERIES: Record<ChartRange, { days: number; timeframe: string; aggregate: string; limit: string }> = {
  '24h': { days: 1, timeframe: 'minute', aggregate: '15', limit: '96' },
  '7d': { days: 7, timeframe: 'hour', aggregate: '1', limit: '168' },
  '30d': { days: 30, timeframe: 'hour', aggregate: '4', limit: '180' },
  '1y': { days: 365, timeframe: 'day', aggregate: '1', limit: '365' },
}

/** CoinGecko failed, timed out or sent a body of an unknown shape. Routes answer 502 `upstream_error`. */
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
const finite = (value: unknown) => {
  const n = numOrNull(value)
  return n !== null && Number.isFinite(n) ? n : null
}
/** CoinGecko sends 0 or null for an unknown price, supply or cap. */
const positive = (value: unknown) => {
  const n = finite(value)
  return n !== null && n > 0 ? n : null
}
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [])
const row = (value: unknown): Row => (value && typeof value === 'object' ? (value as Row) : {})
const httpsUrl = (value: unknown) => {
  const url = text(value)
  return url && /^https:\/\/[^\s]+$/.test(url) ? url : null
}
const handle = (value: unknown) => {
  const name = text(value)
  return name && /^\w{1,15}$/.test(name) ? name : null
}

/** Always keeps the last point: it is the live price. */
function thin<T>(points: T[], max: number): T[] {
  const step = Math.ceil(points.length / max)
  return step <= 1 ? points : points.filter((_, i) => (points.length - 1 - i) % step === 0)
}

function list(what: string, value: unknown): Row[] {
  if (!Array.isArray(value)) throw new UpstreamError(`${what}: an unknown body shape`)
  return value.filter((row): row is Row => !!row && typeof row === 'object')
}

function attributes(what: string, body: unknown): Row {
  const found = (body as { data?: { attributes?: unknown } } | null)?.data?.attributes
  if (!found || typeof found !== 'object') throw new UpstreamError(`${what}: an unknown body shape`)
  return found as Row
}

/**
 * Drops a row without a valid time, because a NaN time would win every earliest-time check. The window then counts as
 * truncated: a dropped row can be the earliest buy.
 */
function timed<T extends { at: number }>({ rows, truncated }: Window<T>): Window<T> {
  const kept = rows.filter((row) => Number.isFinite(row.at))
  return { rows: kept, truncated: truncated || kept.length < rows.length }
}

/**
 * The CoinGecko Pro client, under the key's limit of 500 calls a minute. Background calls (the wallet scan) stop at 350
 * in any 60 seconds and wait in one queue, so only the first of them sleeps. An interactive call (the picker) can use
 * the last 50, and waits at most 1 second, else it fails with UpstreamError: thus a scan never holds a screen for a
 * minute. Each call stops after 8 seconds, before the 10-second idle timeout of `Bun.serve`, so the client gets 502
 * and not a dropped connection. An error message names the call and the status only: never the key, and never the
 * wallet address. `serverNow` is the CoinGecko clock, from the `Date` header of the last answer.
 */
export function createCoinGecko({ apiKey, fetch = globalThis.fetch, now = Date.now, sleep = Bun.sleep }: Options) {
  const sent: number[] = []
  let queue: Promise<void> = Promise.resolve()
  let offset = 0

  async function take(what: string, limit: number, giveUp: number | null) {
    for (;;) {
      while (sent.length > 0 && sent[0]! <= now() - MINUTE_MS) sent.shift()
      if (sent.length < limit) return void sent.push(now())
      const free = sent[sent.length - limit]! + MINUTE_MS
      if (giveUp !== null && free > giveUp) throw new UpstreamError(`${what}: rate limit`)
      await sleep(free - now())
    }
  }

  function slot(what: string, interactive: boolean) {
    if (interactive) return take(what, CALLS_PER_MINUTE, now() + INTERACTIVE_WAIT_MS)
    const turn = queue.then(() => take(what, BACKGROUND_PER_MINUTE, null))
    queue = turn.catch(() => {})
    return turn
  }

  /** With `optional`, a 404 gives null: the token has no pool or no page, which is data and not a failure. */
  async function get(
    what: string,
    path: string,
    {
      query = {},
      optional = false,
      interactive = false,
    }: { query?: Record<string, string>; optional?: boolean; interactive?: boolean } = {},
  ): Promise<unknown> {
    await slot(what, interactive)
    const url = new URL(BASE_URL + path)
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
    const response = await fetch(url, {
      headers: { accept: 'application/json', 'x-cg-pro-api-key': apiKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw new UpstreamError(`${what}: ${error instanceof Error ? error.name : 'fetch failed'}`)
    })
    const date = Date.parse(response.headers.get('date') ?? '')
    if (Number.isFinite(date)) offset = date - now()
    if (optional && response.status === 404) return null
    if (!response.ok) throw new UpstreamError(`${what}: HTTP ${response.status}`)
    return response.json().catch(() => {
      throw new UpstreamError(`${what}: the body is not JSON`)
    })
  }

  /** The rows of one time window, at most 10 pages, so one very active wallet cannot spend the credit budget. */
  async function pages(what: string, path: string, from: number, to: number): Promise<Window<Row>> {
    const rows: Row[] = []
    let cursor: string | null = null
    for (let page = 0; page < MAX_PAGES; page++) {
      const query: Record<string, string> = { from: String(from), to: String(to), per_page: PAGE_SIZE }
      if (cursor) query.cursor = cursor
      const body = (await get(what, path, { query })) as { data?: unknown; meta?: { next_cursor?: unknown } }
      rows.push(...list(what, body?.data).map((row) => (row.attributes ?? {}) as Row))
      cursor = typeof body?.meta?.next_cursor === 'string' ? body.meta.next_cursor : null
      if (!cursor) break
    }
    return { rows, truncated: cursor !== null }
  }

  return {
    /** The time on the CoinGecko clock: never ahead of it, because the `Date` header has whole seconds. */
    serverNow: () => now() + offset,

    /**
     * The Solana balances of a wallet, at most 50 rows (data gate), and the USD value of the whole wallet. Native SOL
     * and wrapped SOL become one row, SOL on the `solana` coin, with the sum of both values.
     */
    async walletBalances(owner: string, interactive = false): Promise<Balances> {
      const what = 'wallet balances'
      const query = { networks: 'solana', sort: 'value_usd_desc' }
      const body = attributes(what, await get(what, `/onchain/wallets/${owner}/balances`, { query, interactive }))
      const rows = list(what, body.balances).flatMap((row): Balance[] => {
        if (typeof row.address !== 'string') return []
        const sol = row.address === NATIVE_SOL || row.address === WSOL
        const coinId = typeof row.coingecko_coin_id === 'string' && row.coingecko_coin_id ? row.coingecko_coin_id : null
        return [
          {
            address: sol ? WSOL : row.address,
            symbol: sol ? 'SOL' : str(row.symbol).toUpperCase(),
            valueUsd: num(row.value_usd),
            priceUsd: num(row.price_usd),
            coinId: sol ? 'solana' : coinId,
          },
        ]
      })
      const balances = new Map<string, Balance>()
      for (const row of rows) {
        const seen = balances.get(row.address)
        if (seen) seen.valueUsd += row.valueUsd
        else balances.set(row.address, row)
      }
      return { totalValueUsd: num(body.total_value_usd), balances: [...balances.values()] }
    },

    /** Buy and sell counts, amounts and the average buy price per token, all time, at most 100 tokens (data gate). */
    async walletPnl(owner: string): Promise<TokenPnl[]> {
      const what = 'wallet PnL'
      const body = attributes(what, await get(what, `/onchain/wallets/${owner}/pnl`, { query: { networks: 'solana' } }))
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
    async walletTrades(owner: string, from: number, to: number): Promise<Window<Trade>> {
      const path = `/onchain/networks/solana/wallets/${owner}/trades`
      const { rows, truncated } = await pages('wallet trades', path, from, to)
      const trades = rows.map((row) => ({
        at: Date.parse(str(row.block_timestamp)),
        from: str(row.from_token_address),
        to: str(row.to_token_address),
        toAmount: num(row.to_token_amount),
        toPriceUsd: num(row.price_to_in_usd),
      }))
      return timed({ rows: trades, truncated })
    },

    /** The token transfers of one window of 30 days or less. Native SOL transfers are not in this endpoint. */
    async walletTransfers(owner: string, from: number, to: number): Promise<Window<Transfer>> {
      const path = `/onchain/networks/solana/wallets/${owner}/transfers`
      const { rows, truncated } = await pages('wallet transfers', path, from, to)
      const transfers = rows.map((row) => ({
        at: Date.parse(str(row.block_timestamp)),
        token: str(row.token_address),
        inbound: row.direction === 'in',
      }))
      return timed({ rows: transfers, truncated })
    },

    /**
     * The daily USD close of the last 365 days, oldest first, from the most liquid pool. A token without a pool gives
     * no candles. The pool can be new, so the candles can start late: the caller checks the first day.
     */
    async tokenOhlcvDay(token: string): Promise<Candle[]> {
      const what = 'token OHLCV'
      const query = { limit: CANDLE_DAYS, currency: 'usd' }
      const found = await get(what, `/onchain/networks/solana/tokens/${token}/ohlcv/day`, { query, optional: true })
      if (found === null) return []
      const body = attributes(what, found)
      if (!Array.isArray(body.ohlcv_list)) throw new UpstreamError(`${what}: an unknown body shape`)
      return body.ohlcv_list
        .flatMap((row: unknown) => (Array.isArray(row) ? [{ at: num(row[0]) * 1000, close: num(row[4]) }] : []))
        .sort((a, b) => a.at - b.at)
    },

    /** The daily USD price of a listed coin for the last 365 days, oldest first: all markets, not one pool. */
    async coinDailyCloses(coinId: string): Promise<Candle[]> {
      const what = 'coin chart'
      const query = { vs_currency: 'usd', days: CANDLE_DAYS, interval: 'daily' }
      const found = await get(what, `/coins/${encodeURIComponent(coinId)}/market_chart`, { query, optional: true })
      if (found === null) return []
      const prices = (found as { prices?: unknown }).prices
      if (!Array.isArray(prices)) throw new UpstreamError(`${what}: an unknown body shape`)
      return prices
        .flatMap((row: unknown) => (Array.isArray(row) ? [{ at: num(row[0]), close: num(row[1]) }] : []))
        .sort((a, b) => a.at - b.at)
    },

    /** Interactive lane: a screen waits. The coin page wins where it has a value, since it covers all markets. */
    async tokenMarket(token: string): Promise<Market> {
      const what = 'token market'
      const [found, info] = await Promise.all([
        get(what, `/onchain/networks/solana/tokens/${token}`, {
          query: { include: 'top_pools' },
          optional: true,
          interactive: true,
        }),
        get(what, `/onchain/networks/solana/tokens/${token}/info`, { optional: true, interactive: true }),
      ])
      if (found === null) return { coinId: null, market: null }
      const onchain = attributes(what, found)
      const page = info === null ? {} : attributes(what, info)
      const pools = (found as { included?: unknown }).included
      const pool = Array.isArray(pools) ? row(pools.find((item) => row(item).type === 'pool')) : {}
      const poolData = row(pool.attributes)
      const poolChange = row(poolData.price_change_percentage)
      const dex = row(row(row(pool.relationships).dex).data).id
      const poolName = text(poolData.name)
      const coinId = token === WSOL ? 'solana' : text(onchain.coingecko_coin_id)
      const market: TokenMarket = {
        listed: false,
        priceUsd: positive(onchain.price_usd),
        change1hPct: finite(poolChange.h1),
        change24hPct: finite(poolChange.h24),
        change7dPct: null,
        change30dPct: null,
        marketCapUsd: positive(onchain.market_cap_usd),
        fdvUsd: positive(onchain.fdv_usd),
        volume24hUsd: positive(row(onchain.volume_usd).h24),
        liquidityUsd: positive(onchain.total_reserve_in_usd),
        circulatingSupply: null,
        totalSupply: positive(onchain.normalized_total_supply),
        athUsd: null,
        athChangePct: null,
        athAt: null,
        holders: positive(row(page.holders).count),
        topPool: poolName ? { name: poolName, dex: text(dex) } : null,
        categories: strings(page.categories),
        website:
          strings(page.websites)
            .map(httpsUrl)
            .find((url) => url !== null) ?? null,
        twitter: handle(page.twitter_handle),
      }
      if (!coinId) return { coinId, market }
      const coin = row(
        await get(what, `/coins/${encodeURIComponent(coinId)}`, {
          query: { community_data: 'false', developer_data: 'false', localization: 'false', tickers: 'false' },
          optional: true,
          interactive: true,
        }),
      )
      const data = row(coin.market_data)
      if (!coin.market_data) return { coinId, market }
      const usd = (name: string) => row(data[name]).usd
      const links = row(coin.links)
      const athAt = Date.parse(str(usd('ath_date')))
      const categories = strings(coin.categories)
      return {
        coinId,
        market: {
          ...market,
          listed: true,
          priceUsd: positive(usd('current_price')) ?? market.priceUsd,
          change1hPct: finite(usd('price_change_percentage_1h_in_currency')) ?? market.change1hPct,
          change24hPct: finite(usd('price_change_percentage_24h_in_currency')) ?? market.change24hPct,
          change7dPct: finite(usd('price_change_percentage_7d_in_currency')),
          change30dPct: finite(usd('price_change_percentage_30d_in_currency')),
          marketCapUsd: positive(usd('market_cap')) ?? market.marketCapUsd,
          fdvUsd: positive(usd('fully_diluted_valuation')) ?? market.fdvUsd,
          volume24hUsd: positive(usd('total_volume')) ?? market.volume24hUsd,
          circulatingSupply: positive(data.circulating_supply),
          totalSupply: positive(data.total_supply) ?? market.totalSupply,
          athUsd: positive(usd('ath')),
          athChangePct: finite(usd('ath_change_percentage')),
          athAt: Number.isFinite(athAt) ? new Date(athAt).toISOString() : null,
          categories: categories.length > 0 ? categories : market.categories,
          website:
            strings(links.homepage)
              .map(httpsUrl)
              .find((url) => url !== null) ?? market.website,
          twitter: handle(links.twitter_screen_name) ?? market.twitter,
        },
      }
    },

    /** Under 2 points inside the range is no history, not a flat line. */
    async priceSeries(token: string, coinId: string | null, range: ChartRange): Promise<Series> {
      const what = 'price series'
      const { days, timeframe, aggregate, limit } = SERIES[range]
      let rows: unknown
      if (coinId) {
        const query = { vs_currency: 'usd', days: String(days) }
        const path = `/coins/${encodeURIComponent(coinId)}/market_chart`
        const found = await get(what, path, { query, optional: true, interactive: true })
        rows = found === null ? [] : (found as { prices?: unknown }).prices
      } else {
        const query = { aggregate, limit, currency: 'usd' }
        const path = `/onchain/networks/solana/tokens/${token}/ohlcv/${timeframe}`
        const found = await get(what, path, { query, optional: true, interactive: true })
        rows = found === null ? [] : attributes(what, found).ohlcv_list
      }
      if (!Array.isArray(rows)) throw new UpstreamError(`${what}: an unknown body shape`)
      const since = now() + offset - days * 24 * HOUR_MS - HOUR_MS
      const points = rows
        .flatMap((item: unknown): [number, number][] =>
          Array.isArray(item) ? [coinId ? [num(item[0]), num(item[1])] : [num(item[0]) * 1000, num(item[4])]] : [],
        )
        .filter(([at, usd]) => at >= since && usd > 0 && Number.isFinite(usd))
        .sort((a, b) => a[0] - b[0])
      if (points.length < 2) return { source: null, points: [] }
      return { source: coinId ? 'coingecko' : 'geckoterminal', points: thin(points, SERIES_POINTS) }
    },

    /** A 404 has no categories; an unexpected response shape is not cached. */
    async tokenInfo(token: string): Promise<{ categories: string[] }> {
      const what = 'token info'
      // Wrapped SOL has no narrative on its on-chain page; use the SOL coin page.
      if (token === WSOL) {
        const coin = await get(what, '/coins/solana', {
          query: {
            community_data: 'false',
            developer_data: 'false',
            localization: 'false',
            market_data: 'false',
            tickers: 'false',
          },
          optional: true,
        })
        const names = (coin as { categories?: unknown } | null)?.categories
        return { categories: Array.isArray(names) ? names.filter((item) => typeof item === 'string') : [] }
      }
      const found = await get(what, `/onchain/networks/solana/tokens/${token}/info`, { optional: true })
      if (found === null) return { categories: [] }
      const body = attributes(what, found)
      const categories = Array.isArray(body.categories)
        ? body.categories.filter((item) => typeof item === 'string')
        : []
      return { categories }
    },

    /**
     * The base token addresses of the trending Solana pools, in rank order, one per pool (a token can repeat). The
     * address is read from the `base_token` relationship id (`solana_<address>`). Interactive lane: a screen waits.
     */
    async trendingPools(): Promise<string[]> {
      const what = 'trending pools'
      const query = { include: 'base_token' }
      const path = '/onchain/networks/solana/trending_pools'
      const body = (await get(what, path, { query, interactive: true })) as { data?: unknown }
      return list(what, body?.data).flatMap((pool) => {
        const id = (pool.relationships as { base_token?: { data?: { id?: unknown } } } | undefined)?.base_token?.data
          ?.id
        return typeof id === 'string' && id.startsWith('solana_') ? [id.slice('solana_'.length)] : []
      })
    },

    async global(): Promise<{ fearGreed: number | null }> {
      const body = (await get('global', '/global')) as { data?: { fear_and_greed_index?: { value?: unknown } } }
      return { fearGreed: numOrNull(body?.data?.fear_and_greed_index?.value) }
    },

    /**
     * The USD price of each token, from its pools, 100 tokens a call: the limit of the Analyst plan in the CoinGecko
     * docs. A token that CoinGecko does not price is not in the map. The call uses the interactive lane: the pulse of
     * open rooms is live, so it fails fast and tries again with the next poll, and never waits behind a wallet scan.
     */
    async tokenPrices(tokens: string[]): Promise<Map<string, number>> {
      const what = 'token prices'
      const prices = new Map<string, number>()
      for (let i = 0; i < tokens.length; i += PRICE_BATCH) {
        const batch = tokens
          .slice(i, i + PRICE_BATCH)
          .map(encodeURIComponent)
          .join(',')
        const found = attributes(
          what,
          await get(what, `/onchain/simple/networks/solana/token_price/${batch}`, { interactive: true }),
        )
        if (!found.token_prices || typeof found.token_prices !== 'object')
          throw new UpstreamError(`${what}: an unknown body shape`)
        for (const [token, value] of Object.entries(found.token_prices)) {
          const usd = num(value)
          if (usd > 0 && Number.isFinite(usd)) prices.set(token, usd)
        }
      }
      return prices
    },

    /**
     * The price, the 24 h change and the logo of each token, on the interactive lane: 100 tokens a call for the price
     * and 50 for the logo (`image_url` of `tokens/multi`, the limit of the Analyst plan). Every asked token is in the
     * map; what CoinGecko does not know is null. Any failed call is an UpstreamError, so the caller does not cache it.
     */
    async quotes(tokens: string[]): Promise<Map<string, Quote>> {
      const what = 'token quotes'
      const quotes = new Map<string, Quote>(
        tokens.map((token) => [token, { symbol: '', imageUrl: null, priceUsd: null, change24hPct: null }]),
      )
      const joined = (batch: string[]) => batch.map(encodeURIComponent).join(',')
      for (let i = 0; i < tokens.length; i += PRICE_BATCH) {
        const batch = tokens.slice(i, i + PRICE_BATCH)
        const query = { include_24hr_price_change: 'true' }
        const path = `/onchain/simple/networks/solana/token_price/${joined(batch)}`
        const found = attributes(what, await get(what, path, { query, interactive: true }))
        const prices = (found.token_prices ?? {}) as Row
        const changes = (found.h24_price_change_percentage ?? {}) as Row
        for (const token of batch) {
          const price = numOrNull(prices[token])
          quotes.get(token)!.priceUsd = price !== null && price > 0 && Number.isFinite(price) ? price : null
          const change = numOrNull(changes[token])
          quotes.get(token)!.change24hPct = change !== null && Number.isFinite(change) ? change : null
        }
      }
      for (let i = 0; i < tokens.length; i += INFO_BATCH) {
        const path = `/onchain/networks/solana/tokens/multi/${joined(tokens.slice(i, i + INFO_BATCH))}`
        const body = (await get(what, path, { interactive: true })) as { data?: unknown }
        for (const row of list(what, body?.data)) {
          const { address, symbol, image_url } = (row.attributes ?? {}) as Row
          const quote = typeof address === 'string' ? quotes.get(address) : undefined
          if (!quote) continue
          quote.symbol = str(symbol).toUpperCase()
          quote.imageUrl = typeof image_url === 'string' && image_url ? image_url : null
        }
      }
      return quotes
    },
  }
}
