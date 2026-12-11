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
import { cors } from 'hono/cors'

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

/** "0.1" from 100,000,000 lamports: at most 4 decimals, no trailing zeros. */
const sol = (lamports: bigint) => (Number(lamports) / 1e9).toFixed(4).replace(/\.?0+$/, '')

// Jupiter's is a fraction: 0.025 is 2.5 %
const impactPct = (quote: JupiterQuote) => Number(quote.priceImpactPct) * 100

type Trade = { side: TradeSide; mint: string; amount: bigint }

/** The trade of a query or a JSON body, or the reason it is not one. A buy's lamports must already be inside the SOL bounds. */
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

/**
 * Solana Pay transaction requests for a trade against SOL through Jupiter, the same swap for the app's own signed-in
 * wallet, and the two reads the trade sheet needs. The server signs nothing and takes no fee: the wallet's account pays
 * the network fee and signs alone. A sell is held to the same SOL bounds as a buy, on the SOL it would get.
 */
export function payRoutes({ db, env, metrics, now, pay }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  let quotes = new Map<string, { until: number; quote: JupiterQuote }>()

  async function quoteOf({ side, mint, amount }: Trade, legacy: boolean): Promise<JupiterQuote | string> {
    const quote =
      side === 'buy'
        ? await pay.jupiter.quote(SOL_MINT, mint, amount, legacy)
        : await pay.jupiter.quote(mint, SOL_MINT, amount, legacy)
    const out = BigInt(quote.outAmount)
    if (side === 'sell' && (out < TRADE_MIN_LAMPORTS || out > TRADE_MAX_LAMPORTS))
      return `The sale must be worth ${sol(TRADE_MIN_LAMPORTS)} to ${sol(TRADE_MAX_LAMPORTS)} SOL.`
    return quote
  }

  async function cachedQuote(trade: Trade) {
    const key = `${trade.side}:${trade.mint}:${trade.amount}`
    const hit = quotes.get(key)
    if (hit && now() < hit.until) return hit.quote
    // the app signs v0 now, so its estimate is of the v0 route
    const quote = await quoteOf(trade, false)
    // ponytail: dropped whole when full; an LRU if the live estimate ever misses too often
    if (quotes.size >= QUOTE_CACHE_SIZE) quotes = new Map()
    if (typeof quote !== 'string') quotes.set(key, { until: now() + QUOTE_CACHE_MS, quote })
    return quote
  }

  /** Jupiter's failures as answers: its refusal is the caller's 400, the rest a 502. */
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

  /**
   * The one path to a swap for both routes: a fresh quote held to the bounds and the impact limit, then Jupiter's
   * unsigned swap for `account`, passed on only when `account` pays and signs it alone. Else the failure as an answer.
   */
  async function checkedSwap(
    c: Context,
    trade: Trade,
    account: string,
    legacy: boolean,
  ): Promise<{ quote: JupiterQuote; swap: JupiterSwap } | Response> {
    let quote: JupiterQuote | string
    let swap: JupiterSwap
    try {
      quote = await quoteOf(trade, legacy)
      if (typeof quote === 'string') return fail(c, 400, 'bad_request', quote)
      if (impactPct(quote) > MAX_PRICE_IMPACT) return fail(c, 400, 'bad_request', PRICE_IMPACT_TOO_HIGH)
      swap = await pay.jupiter.swap(quote, account, legacy)
    } catch (error) {
      return failed(c, error)
    }
    if (!signsAlone(swap.transaction, account)) {
      console.error('JupiterError: a swap transaction that the account does not sign alone')
      return fail(c, 502, 'upstream_error', 'Jupiter did not answer. Try again.')
    }
    return { quote, swap }
  }

  app.use('/pay/swap', cors({ origin: '*', allowMethods: ['GET', 'POST'] }))

  /** The Solana Pay GET: who asks the wallet to sign. */
  app.get('/pay/swap', (c) => c.json({ label: 'Tailseek', icon: `${env.publicBaseUrl}/icon.png` }))

  /** The Solana Pay POST: the checked swap for `account`, legacy because a Solana Pay wallet rebuilds the message. */
  app.post('/pay/swap', async (c) => {
    const trade = readTrade(c.req.query())
    if (typeof trade === 'string') return fail(c, 400, 'bad_request', trade)
    const account = (await readJson(c))?.account
    if (typeof account !== 'string' || !isAddress(account))
      return fail(c, 400, 'bad_request', 'account must be a Solana address.')
    const checked = await checkedSwap(c, trade, account, true)
    if (checked instanceof Response) return checked
    const { quote, swap } = checked
    const [found] = await metrics.quotes([{ token: trade.mint, symbol: '' }])
    const symbol = /^[\w.$-]{1,12}$/.test(found?.symbol ?? '') ? found!.symbol : 'token'
    const message =
      trade.side === 'buy'
        ? `Buy ${symbol} with ${sol(trade.amount)} SOL via Jupiter`
        : `Sell ${symbol} for ~${sol(BigInt(quote.outAmount))} SOL via Jupiter`
    return c.json({ transaction: swap.transaction, message })
  })

  /**
   * The app's swap: the checked swap for the session's own address, never one the client names, as v0 with lookup
   * tables because the app's wallet signs it as is and those routes trade better.
   */
  app.post('/pay/tx', session, async (c) => {
    const trade = readTrade(await readJson(c))
    if (typeof trade === 'string') return fail(c, 400, 'bad_request', trade)
    const checked = await checkedSwap(c, trade, c.var.profile.address, false)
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

  /** The live estimate of the trade sheet. */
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

  /** The balances the trade sheet bounds its amounts by, and the SOL price it turns dollars into lamports with. */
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

/**
 * True when the base64 transaction is unsigned and `account` is its fee payer and its only signer: then the wallet
 * signs it alone, and nothing else (a hidden second signer, a different payer) can ride along.
 */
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
