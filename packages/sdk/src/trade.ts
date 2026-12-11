/** Exclude wrapped SOL because SOL is already the other side of every trade. */
export const SOL_MINT = 'So11111111111111111111111111111111111111112'

// Maintain a stablecoin list because no upstream endpoint classifies those mints for this check.
const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
  'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA', // USDS
  '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH', // USDG
  '9zNQRsGLjNKwCUU5Gq5LR8beUCPzQMVMqKAi3SSZh54u', // FDUSD
])

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export const isTradableMint = (mint: string): boolean => MINT.test(mint) && mint !== SOL_MINT && !STABLE_MINTS.has(mint)

export const TRADE_MIN_LAMPORTS = 1_000_000n
export const TRADE_MAX_LAMPORTS = 10_000_000_000n
/** Above this price impact, in percent, a swap loses too much to the pool, so it is refused. */
export const MAX_PRICE_IMPACT = 5
export const PRICE_IMPACT_TOO_HIGH = 'Price impact is too high for this amount. Try less.'

export type TradeSide = 'buy' | 'sell'

export type PayWalletResponse = { lamports: string; amount: string; decimals: number; solUsd: number | null }

export type PayQuoteResponse = { inAmount: string; outAmount: string; priceImpactPct: number }

export type PayTxResponse = PayQuoteResponse & { transaction: string; lastValidBlockHeight: string }
