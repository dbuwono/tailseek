import { getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder, isAddress } from '@solana/kit'
import {
  isTradableMint,
  MAX_PRICE_IMPACT,
  PRICE_IMPACT_TOO_HIGH,
  SOL_MINT,
  TRADE_MAX_LAMPORTS,
  TRADE_MIN_LAMPORTS,
  type PayQuoteResponse,
  type PayTxResponse,
  type PayWalletResponse,
  type TradeSide,
} from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { describe } from '../chain'
import { fail, readJson } from '../http'
import {
  JupiterError,
  NoRouteError,
  SimulationError,
  type Jupiter,
  type JupiterQuote,
  type JupiterSwap,
} from './jupiter'
import type { WalletReader } from './wallet'

export type Pay = { jupiter: Jupiter; wallet: WalletReader }

const QUOTE_CACHE_MS = 5_000
const QUOTE_CACHE_SIZE = 500
const U64_MAX = 2n ** 64n - 1n
const AMOUNT = /^[1-9]\d{0,19}$/

const sol = (lamports: bigint) => (Number(lamports) / 1e9).toFixed(4).replace(/\.?0+$/, '')

const impactPct = (quote: JupiterQuote) => Number(quote.priceImpactPct) * 100

type Trade = { side: TradeSide; mint: string; amount: bigint }

function readTrade(input: unknown): Trade | string {
  const { side, mint = '', amount = '' } = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (side !== 'buy' && side !== 'sell') return 'side must be buy or sell.'
  if (typeof mint !== 'string' || !isTradableMint(mint)) return 'mint must be a token other than SOL or a stablecoin.'
  if (typeof amount !== 'string' || !AMOUNT.test(amount) || BigInt(amount) > U64_MAX)
    return 'amount must be a whole number of base units above 0.'
  const value = BigInt(amount)
  if (side === 'buy' && (value < TRADE_MIN_LAMPORTS || value > TRADE_MAX_LAMPORTS))
    return `amount must be from ${sol(TRADE_MIN_LAMPORTS)} to ${sol(TRADE_MAX_LAMPORTS)} SOL.`
  return { side, mint, amount: value }
}

/** The server signs nothing and takes no fee: the wallet pays the network fee and signs alone. */
export function payRoutes({ db, metrics, now, pay }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  let quotes = new Map<string, { until: number; quote: JupiterQuote }>()

  async function quoteOf({ side, mint, amount }: Trade): Promise<JupiterQuote | string> {
    const quote =
      side === 'buy' ? await pay.jupiter.quote(SOL_MINT, mint, amount) : await pay.jupiter.quote(mint, SOL_MINT, amount)
    const out = BigInt(quote.outAmount)
    if (side === 'sell' && (out < TRADE_MIN_LAMPORTS || out > TRADE_MAX_LAMPORTS))
      return `The sale must be worth ${sol(TRADE_MIN_LAMPORTS)} to ${sol(TRADE_MAX_LAMPORTS)} SOL.`
    return quote
  }

  async function cachedQuote(trade: Trade) {
    const key = `${trade.side}:${trade.mint}:${trade.amount}`
    const hit = quotes.get(key)
    if (hit && now() < hit.until) return hit.quote
    const quote = await quoteOf(trade)
    // Dropped whole when full: a miss only costs one more quote.
    if (quotes.size >= QUOTE_CACHE_SIZE) quotes = new Map()
    if (typeof quote !== 'string') quotes.set(key, { until: now() + QUOTE_CACHE_MS, quote })
    return quote
  }

  function failed(c: Context, error: unknown) {
    if (error instanceof NoRouteError) return fail(c, 400, 'bad_request', 'Jupiter has no route for this trade.')
    if (error instanceof SimulationError)
      return fail(c, 400, 'bad_request', 'This swap would fail. Check your SOL balance.')
    if (error instanceof JupiterError) {
      console.error(`${error.name}: ${error.message}`)
      return fail(c, 502, 'upstream_error', 'Jupiter did not answer. Try again.')
    }
    throw error
  }

  /** Check a fresh quote so limits apply to the transaction the wallet will sign. */
  async function checkedSwap(
    c: Context,
    trade: Trade,
    account: string,
    minOut: bigint | null,
  ): Promise<{ quote: JupiterQuote; swap: JupiterSwap } | Response> {
    let quote: JupiterQuote | string
    let swap: JupiterSwap
    try {
      quote = await quoteOf(trade)
      if (typeof quote === 'string') return fail(c, 400, 'bad_request', quote)
      if (impactPct(quote) > MAX_PRICE_IMPACT) return fail(c, 400, 'bad_request', PRICE_IMPACT_TOO_HIGH)
      // Reject a worse fresh quote before the wallet opens so it cannot bypass the approved minimum.
      if (minOut !== null && BigInt(quote.outAmount) < minOut)
        return fail(c, 400, 'bad_request', 'The price moved. Check the new amount.')
      swap = await pay.jupiter.swap(quote, account)
    } catch (error) {
      return failed(c, error)
    }
    if (!signsAlone(swap.transaction, account)) {
      console.error('JupiterError: a swap transaction that the account does not sign alone')
      return fail(c, 502, 'upstream_error', 'Jupiter did not answer. Try again.')
    }
    return { quote, swap }
  }

  /** Build for the authenticated wallet so a caller cannot choose another payer. */
  app.post('/pay/tx', session, async (c) => {
    const body = await readJson(c)
    const trade = readTrade(body)
    if (typeof trade === 'string') return fail(c, 400, 'bad_request', trade)
    const minOut = body?.minOut
    if (minOut !== undefined && (typeof minOut !== 'string' || !AMOUNT.test(minOut)))
      return fail(c, 400, 'bad_request', 'minOut must be a whole number of base units above 0.')
    const checked = await checkedSwap(c, trade, c.var.profile.address, minOut === undefined ? null : BigInt(minOut))
    if (checked instanceof Response) return checked
    const { quote, swap } = checked
    return c.json<PayTxResponse>({
      transaction: swap.transaction,
      lastValidBlockHeight: String(swap.lastValidBlockHeight),
      inAmount: quote.inAmount,
      outAmount: quote.outAmount,
      priceImpactPct: impactPct(quote),
    })
  })

  app.get('/pay/quote', async (c) => {
    const trade = readTrade(c.req.query())
    if (typeof trade === 'string') return fail(c, 400, 'bad_request', trade)
    try {
      const quote = await cachedQuote(trade)
      if (typeof quote === 'string') return fail(c, 400, 'bad_request', quote)
      return c.json<PayQuoteResponse>({
        inAmount: quote.inAmount,
        outAmount: quote.outAmount,
        priceImpactPct: impactPct(quote),
      })
    } catch (error) {
      return failed(c, error)
    }
  })

  app.get('/pay/wallet', async (c) => {
    const { account = '', mint = '' } = c.req.query()
    if (!isAddress(account)) return fail(c, 400, 'bad_request', 'account must be a Solana address.')
    if (!isTradableMint(mint))
      return fail(c, 400, 'bad_request', 'mint must be a token other than SOL or a stablecoin.')
    try {
      const [wallet, [solQuote]] = await Promise.all([
        pay.wallet(account, mint),
        metrics.quotes([{ token: SOL_MINT, symbol: 'SOL' }]),
      ])
      return c.json<PayWalletResponse>({
        lamports: String(wallet.lamports),
        amount: String(wallet.amount),
        decimals: wallet.decimals,
        solUsd: solQuote?.priceUsd ?? null,
      })
    } catch (error) {
      console.error(`wallet read failed: ${describe(error)}`)
      return fail(c, 502, 'upstream_error', 'Solana did not answer. Try again.')
    }
  })

  return app
}

/** Check payer and signer slots so a returned transaction cannot insert another required signer. */
export function signsAlone(base64: string, account: string): boolean {
  try {
    const transaction = getTransactionDecoder().decode(getBase64Encoder().encode(base64))
    const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes)
    return (
      message.header.numSignerAccounts === 1 &&
      message.staticAccounts[0] === account &&
      Object.values(transaction.signatures).every((signature) => !signature || signature.every((byte) => byte === 0))
    )
  } catch {
    return false
  }
}
