/** Wrapped SOL: the other side of every trade, so there is nothing to trade it for. */
export const SOL_MINT = 'So11111111111111111111111111111111111111112'

// ponytail: a fixed list of the big Solana stablecoins; take `isStable` from an endpoint if one ever sends it
const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
  'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA', // USDS
  '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH', // USDG
  '9zNQRsGLjNKwCUU5Gq5LR8beUCPzQMVMqKAi3SSZh54u', // FDUSD
])

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** A mint the app trades against SOL: a base58 address, not SOL itself, not a stablecoin. The backend checks the same. */
export const isTradableMint = (mint: string): boolean => MINT.test(mint) && mint !== SOL_MINT && !STABLE_MINTS.has(mint)

/** The SOL side of one trade must be at least 0.001 SOL and at most 10 SOL, in lamports. */
export const TRADE_MIN_LAMPORTS = 1_000_000n
export const TRADE_MAX_LAMPORTS = 10_000_000_000n
/** Above this price impact, in percent, a swap loses too much to the pool, so it is refused. */
export const MAX_PRICE_IMPACT = 5
export const PRICE_IMPACT_TOO_HIGH = 'Price impact is too high for this amount. Try less.'

export type TradeSide = 'buy' | 'sell'

/**
 * `GET /pay/wallet?account=&mint=` (no session): what the trade sheet needs from mainnet. `lamports` is the SOL
 * balance, `amount` the token balance in base units (both decimal strings), `decimals` the mint's, `solUsd` the SOL
 * price or null when CoinGecko did not answer. Errors: 400 `bad_request`, 502 `upstream_error`.
 */
export type PayWalletResponse = { lamports: string; amount: string; decimals: number; solUsd: number | null }

/**
 * `GET /pay/quote?side=&mint=&amount=` (no session): a Jupiter estimate, cached 5 s. `amount` is lamports to spend
 * (`buy`) or token base units to sell (`sell`). `inAmount`/`outAmount` are base-unit strings; `priceImpactPct` is a
 * percent (2.5 means 2.5 %). Errors: 400 `bad_request` (bad input, out of the SOL bounds, no route), 502
 * `upstream_error`.
 */
export type PayQuoteResponse = { inAmount: string; outAmount: string; priceImpactPct: number }

/**
 * `POST /pay/tx` with `{ side, mint, amount }` (session): the unsigned Jupiter swap for the session's own wallet, base64
 * v0, which only that wallet signs. `lastValidBlockHeight` (decimal string) is the last block it can land in; the rest
 * is the quote it was built from, as in `PayQuoteResponse`. Errors: 401, 400 `bad_request`, 502 `upstream_error`.
 */
export type PayTxResponse = PayQuoteResponse & { transaction: string; lastValidBlockHeight: string }

/**
 * The Solana Pay transaction request for one trade: `POST <api>/pay/swap?side=&mint=&amount=` with `{ account }`
 * answers an unsigned Jupiter swap for the wallet to sign and send.
 */
export const payLink = (api: string, side: TradeSide, mint: string, amount: bigint): string =>
  `solana:${encodeURIComponent(`${api}/pay/swap?side=${side}&mint=${mint}&amount=${amount}`)}`
