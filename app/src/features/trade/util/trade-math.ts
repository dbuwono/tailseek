import {
  MAX_PRICE_IMPACT,
  PRICE_IMPACT_TOO_HIGH,
  TRADE_MAX_LAMPORTS,
  TRADE_MIN_LAMPORTS,
  type TradeSide,
} from '@tailseek/sdk/trade'

const LAMPORTS_PER_SOL = 1e9
/** Kept back from a buy: the network and priority fee, and rent for a new token account. */
export const BUY_RESERVE_LAMPORTS = 10_000_000n
/** A sell needs this much SOL for its fee and the short-lived wrapped SOL account. */
export const SELL_FEE_LAMPORTS = 3_000_000n

const BUY_USD = [1, 5, 10, 25, 50, 100] as const
const BUY_CHIPS = 3
export const SELL_PCT = [25, 50, 100] as const

/** Dollars typed into the sheet, or null: "25", "$25.50", "1,000". */
export function parseUsd(text: string): number | null {
  const usd = Number(text.replace(/[$,\s]/g, ''))
  return text.trim() !== '' && Number.isFinite(usd) && usd > 0 ? usd : null
}

/** The lamports that `usd` buys at `solUsd`, rounded down so the person never pays more than they typed. */
export function usdToLamports(usd: number, solUsd: number): bigint {
  const lamports = Math.floor((usd / solUsd) * LAMPORTS_PER_SOL)
  return Number.isFinite(lamports) && lamports > 0 ? BigInt(lamports) : 0n
}

/** `pct` percent of `amount`, rounded down; 100 is all of it. */
export const percentOf = (amount: bigint, pct: number): bigint => (amount * BigInt(pct)) / 100n

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/**
 * A base-unit amount for people: "1,234", "128.9", "0.000123". Fewer decimals the bigger it is, at most `small` below
 * 1; never rounded up.
 */
export function formatUnits(amount: bigint, decimals: number, small = 6): string {
  const scale = BigInt(`1${'0'.repeat(decimals)}`)
  const whole = amount / scale
  const keep = whole >= 1000n ? 0 : whole >= 1n ? 2 : small
  const frac = (amount % scale).toString().padStart(decimals, '0').slice(0, keep).replace(/0+$/, '')
  return `${group(whole.toString())}${frac ? `.${frac}` : ''}`
}

export const formatSol = (lamports: bigint) => formatUnits(lamports, 9, 4)

/** Keeps the final figure's decimals so the digits don't jump while counting; ends on `formatUnits`. */
export function countUnits(amount: bigint, decimals: number, progress: number, small = 6): string {
  const final = formatUnits(amount, decimals, small)
  if (progress >= 1) return final
  const digits = final.split('.')[1]?.length ?? 0
  const scale = BigInt(`1${'0'.repeat(decimals)}`)
  const part = (amount * BigInt(Math.round(Math.max(progress, 0) * 1000))) / 1000n
  const frac = (part % scale).toString().padStart(decimals, '0').slice(0, digits)
  return `${group((part / scale).toString())}${digits ? `.${frac}` : ''}`
}

/** "$24.80". */
export const formatUsd = (usd: number) =>
  `$${usd.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`

/** The dollar value of `lamports` at `solUsd`. */
export const lamportsToUsd = (lamports: bigint, solUsd: number) => (Number(lamports) / LAMPORTS_PER_SOL) * solUsd

/** The most a buy can spend in dollars (balance less the reserve, within the trade cap), rounded down to cents. */
export function maxBuyUsd(balance: bigint, solUsd: number): number {
  const spendable = balance - BUY_RESERVE_LAMPORTS
  const lamports = spendable < TRADE_MAX_LAMPORTS ? spendable : TRADE_MAX_LAMPORTS
  if (lamports < TRADE_MIN_LAMPORTS) return 0
  return Math.floor(lamportsToUsd(lamports, solUsd) * 100) / 100
}

/** The largest presets the wallet can pay, then Max; a wallet below the minimum gets no chips. */
export function buyChips(maxUsd: number): { label: string; usd: number }[] {
  if (maxUsd <= 0) return []
  const fits = BUY_USD.filter((usd) => usd < maxUsd).slice(-BUY_CHIPS)
  return [...fits.map((usd) => ({ label: `$${usd}`, usd })), { label: 'Max', usd: maxUsd }]
}

/** Why a buy of `lamports` cannot go ahead with `balance`, or null when it can. */
export function buyBlock(lamports: bigint | null, balance: bigint): string | null {
  if (lamports === null) return 'Enter an amount'
  if (lamports < TRADE_MIN_LAMPORTS) return 'Amount too small'
  if (lamports > TRADE_MAX_LAMPORTS) return `Max ${formatSol(TRADE_MAX_LAMPORTS)} SOL per trade`
  if (lamports + BUY_RESERVE_LAMPORTS > balance) return 'Not enough SOL'
  return null
}

/** Why a sell of `amount` cannot go ahead with `balance` lamports, or null when it can. */
export function sellBlock(amount: bigint, balance: bigint): string | null {
  if (amount <= 0n) return 'Nothing to sell'
  if (balance < SELL_FEE_LAMPORTS) return 'Not enough SOL for fees'
  return null
}

/** The price impact line, only when it is worth a look. */
export const impactLine = (pct: number) => (pct > 1 ? `Price impact ${pct.toFixed(1)}%` : null)

/** Why the quoted price impact stops the trade (the server refuses the same), or null. */
export const impactBlock = (pct: number) => (pct > MAX_PRICE_IMPACT ? PRICE_IMPACT_TOO_HIGH : null)

/** At most 1 % under the quote the person approved; the server refuses a fresh quote below it. */
export const minOut = (out: bigint) => out - out / 100n

/** Jupiter's swap page, for a phone where no wallet takes `solana:` links. */
export const jupiterPage = (side: TradeSide, mint: string) =>
  side === 'buy' ? `https://jup.ag/swap/SOL-${mint}` : `https://jup.ag/swap/${mint}-SOL`
