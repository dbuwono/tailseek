/**
 * Day-1 data gate. Measures what the Coingecko wallet endpoints return for real Solana wallets: history depth, PnL
 * fields, call count and time. The result decides whether the metrics engine can scan 12 months of trades or starts
 * with the reduced metric set. It also checks that the price stream (channel G1) works with our key, and how many
 * updates, and so credits, it sends. Run from backend/, where Bun loads .env:
 *
 *   bun scripts/data-gate.ts <address> <address> <address>
 *
 * The output names wallets W1, W2, W3 only, so the result can be shared without the addresses.
 */

type Json = Record<string, any>

const BASE_URL = 'https://pro-api.coingecko.com/api/v3'
const STREAM_URL = 'wss://stream.coingecko.com/v1'
const WINDOW_SECONDS = 30 * 86_400
const WINDOWS = 12
const MAX_PAGES = 10
const STREAM_SECONDS = 15
const CREDITS_PER_STREAM_MESSAGE = 0.1
const STREAM_TOKENS = {
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  WIF: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
}

let calls = 0

function apiKey(): string {
  const key = process.env.COINGECKO_API_KEY
  if (!key) throw new Error('COINGECKO_API_KEY is missing. Put it in backend/.env.')
  return key
}

async function get(path: string, query: Record<string, string> = {}): Promise<Json> {
  const url = new URL(BASE_URL + path)
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
  calls++
  const response = await fetch(url, { headers: { accept: 'application/json', 'x-cg-pro-api-key': apiKey() } })
  if (!response.ok) throw new Error(`${response.status} ${path}: ${(await response.text()).slice(0, 300)}`)
  return response.json()
}

/** Follows the cursor for at most MAX_PAGES pages, so one very active wallet cannot spend the credit budget. */
async function allPages(path: string, query: Record<string, string>): Promise<{ rows: Json[]; capped: boolean }> {
  const rows: Json[] = []
  let cursor: string | null = null
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await get(path, cursor ? { ...query, cursor } : query)
    rows.push(...(result.data ?? []))
    cursor = result.meta?.next_cursor ?? null
    if (!cursor) return { rows, capped: false }
  }
  return { rows, capped: true }
}

/** Reads 12 back-to-back windows of 30 days or less, newest first. */
async function scan(kind: 'trades' | 'transfers', address: string, nowSeconds: number) {
  const rows: Json[] = []
  let cappedWindows = 0
  for (let i = 0; i < WINDOWS; i++) {
    const to = nowSeconds - i * WINDOW_SECONDS
    const from = to - WINDOW_SECONDS + 1
    const path = `/onchain/networks/solana/wallets/${address}/${kind}`
    const window = await allPages(path, { from: String(from), to: String(to), per_page: '300' })
    rows.push(...window.rows)
    if (window.capped) cappedWindows++
  }
  return { rows, cappedWindows }
}

function earliest(rows: Json[]): string {
  const times = rows
    .map((row) => row.attributes?.block_timestamp)
    .filter(Boolean)
    .sort()
  return times[0]?.slice(0, 10) ?? 'none'
}

/**
 * Recomputes the average buy price of one token from the scanned trade rows, as a cross-check of the PnL endpoint.
 * It compares only when the scan found every buy that PnL counts, because PnL covers all time and the scan 12 months.
 */
function crossCheck(token: Json, trades: Json[]) {
  const buys = trades.filter((row) => row.attributes?.to_token_address === token.address)
  const amount = buys.reduce((sum, row) => sum + Number(row.attributes.to_token_amount), 0)
  const usd = buys.reduce(
    (sum, row) => sum + Number(row.attributes.to_token_amount) * Number(row.attributes.price_to_in_usd),
    0,
  )
  const scanAvg = amount > 0 ? usd / amount : null
  const pnlAvg = Number(token.average_buy_price_usd)
  const comparable = scanAvg !== null && buys.length === token.total_buy_count
  return {
    buysInScan: buys.length,
    scanAvg: scanAvg === null ? 'none' : scanAvg.toPrecision(6),
    diffPct: comparable ? (((scanAvg - pnlAvg) / pnlAvg) * 100).toFixed(2) : 'n/a',
  }
}

async function measure(label: string, address: string, nowSeconds: number) {
  calls = 0
  const started = performance.now()
  const balances = await get(`/onchain/wallets/${address}/balances`, { networks: 'solana', sort: 'value_usd_desc' })
  const pnl = await get(`/onchain/wallets/${address}/pnl`, { networks: 'solana' })
  const trades = await scan('trades', address, nowSeconds)
  const transfers = await scan('transfers', address, nowSeconds)
  const holdings: Json[] = balances.data?.attributes?.balances ?? []
  const tokens: Json[] = pnl.data?.attributes?.token_stats ?? []
  if (!balances.data?.attributes?.balances) console.error(`${label}: unexpected balances shape`, Object.keys(balances))
  if (!pnl.data?.attributes?.token_stats) console.error(`${label}: unexpected PnL shape`, Object.keys(pnl))
  return {
    row: [
      label,
      earliest(trades.rows),
      earliest(transfers.rows),
      trades.rows.length,
      transfers.rows.length,
      trades.cappedWindows + transfers.cappedWindows,
      holdings.length,
      tokens.length,
      tokens.filter((token) => token.average_buy_price_usd == null).length,
      calls,
      ((performance.now() - started) / 1000).toFixed(1),
    ],
    pnlSample: tokens
      .filter((token) => token.total_buy_count > 0)
      .map((token) => ({ token, check: crossCheck(token, trades.rows) }))
      .sort((a, b) => b.check.buysInScan - a.check.buysInScan)
      .slice(0, 3)
      .map(({ token, check }) => [
        label,
        token.symbol,
        Number(token.average_buy_price_usd).toPrecision(6),
        token.total_buy_count,
        token.total_sell_count,
        check.buysInScan,
        check.scanAvg,
        check.diffPct,
      ]),
  }
}

/** Subscribes channel G1 for STREAM_TOKENS for STREAM_SECONDS and counts the price updates. */
function measureStream(): Promise<{ firstUpdateS: string; updates: number; error: string }> {
  const identifier = JSON.stringify({ channel: 'OnchainSimpleTokenPrice' })
  const tokens = Object.values(STREAM_TOKENS).map((address) => `solana:${address}`)
  const started = performance.now()
  let firstUpdateS = 'none'
  let updates = 0
  let error = 'none'
  const socket = new WebSocket(`${STREAM_URL}?x_cg_pro_api_key=${apiKey()}`)
  socket.onopen = () => socket.send(JSON.stringify({ command: 'subscribe', identifier }))
  socket.onerror = () => (error = 'socket error')
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data))
    if (message.type === 'confirm_subscription') {
      const data = JSON.stringify({ 'network_id:token_addresses': tokens, action: 'set_tokens' })
      socket.send(JSON.stringify({ command: 'message', identifier, data }))
    } else if (message.c === 'G1') {
      updates++
      if (firstUpdateS === 'none') firstUpdateS = ((performance.now() - started) / 1000).toFixed(1)
    } else if (message.code !== undefined && message.code !== 2000 && message.code !== 3000) {
      error = `${message.code} ${message.message}`
    }
  }
  return new Promise((resolve) =>
    setTimeout(() => {
      socket.close()
      resolve({ firstUpdateS, updates, error })
    }, STREAM_SECONDS * 1000),
  )
}

function table(header: string[], rows: unknown[][]): string {
  return [header, header.map(() => '---'), ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n')
}

const addresses = process.argv.slice(2)
if (addresses.length === 0) throw new Error('Usage: bun scripts/data-gate.ts <address> [address] [address]')
const nowSeconds = Math.floor(Date.now() / 1000)
const results = []
for (const [index, address] of addresses.entries()) results.push(await measure(`W${index + 1}`, address, nowSeconds))
const stream = await measureStream()

console.log(
  table(
    [
      'Wallet',
      'Earliest trade',
      'Earliest transfer',
      'Trades',
      'Transfers',
      'Capped windows',
      'Holdings',
      'PnL tokens',
      'No avg buy',
      'Calls',
      'Seconds',
    ],
    results.map((result) => result.row),
  ),
)
console.log(
  '\nPnL cross-check: average buy price from PnL against the same value recomputed from the scanned trades:\n',
)
console.log(
  table(
    ['Wallet', 'Token', 'PnL avg buy USD', 'PnL buys', 'PnL sells', 'Buys in scan', 'Scan avg buy USD', 'Diff %'],
    results.flatMap((result) => result.pnlSample),
  ),
)
const perHour = (stream.updates / STREAM_SECONDS) * 3600
console.log(`\nPrice stream G1 (${Object.keys(STREAM_TOKENS).join(', ')}, ${STREAM_SECONDS} s):\n`)
console.log(
  table(
    ['First update (s)', 'Updates', 'Updates per hour', 'Credits per hour', 'Error'],
    [
      [
        stream.firstUpdateS,
        stream.updates,
        Math.round(perHour),
        Math.round(perHour * CREDITS_PER_STREAM_MESSAGE),
        stream.error,
      ],
    ],
  ),
)
