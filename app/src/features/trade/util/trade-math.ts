import { MAX_PRICE_IMPACT, PRICE_IMPACT_TOO_HIGH, TRADE_MAX_LAMPORTS, TRADE_MIN_LAMPORTS } from '@tailseek/sdk/trade'

const LAMPORTS_PER_SOL = 1e9
/** Reserve enough SOL for fees and new token account rent. */
export const BUY_RESERVE_LAMPORTS = 10_000_000n
/** Reserve SOL for fees and the temporary wrapped SOL account on a sell. */
export const SELL_FEE_LAMPORTS = 3_000_000n

const BUY_USD = [1, 5, 10, 25, 50, 100] as const
const BUY_CHIPS = 3
export const SELL_PCT = [25, 50, 100] as const

export function parseUsd(text: string): number | null {
  const usd = Number(text.replace(/[$,\s]/g, ''))
  return text.trim() !== '' && Number.isFinite(usd) && usd > 0 ? usd : null
}

/** The lamports that `usd` buys at `solUsd`, rounded down so the person never pays more than they typed. */
export function usdToLamports(usd: number, solUsd: number): bigint {
  const lamports = Math.floor((usd / solUsd) * LAMPORTS_PER_SOL)
  return Number.isFinite(lamports) && lamports > 0 ? BigInt(lamports) : 0n
}

export const percentOf = (amount: bigint, pct: number): bigint => (amount * BigInt(pct)) / 100n

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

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

export const formatUsd = (usd: number) =>
  `$${usd.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`

export const lamportsToUsd = (lamports: bigint, solUsd: number) => (Number(lamports) / LAMPORTS_PER_SOL) * solUsd

export function maxBuyUsd(balance: bigint, solUsd: number): number {
  const spendable = balance - BUY_RESERVE_LAMPORTS
  const lamports = spendable < TRADE_MAX_LAMPORTS ? spendable : TRADE_MAX_LAMPORTS
  if (lamports < TRADE_MIN_LAMPORTS) return 0
  return Math.floor(lamportsToUsd(lamports, solUsd) * 100) / 100
}

export function buyChips(maxUsd: number): { label: string; usd: number }[] {
  if (maxUsd <= 0) return []
  const fits = BUY_USD.filter((usd) => usd < maxUsd).slice(-BUY_CHIPS)
  return [...fits.map((usd) => ({ label: `$${usd}`, usd })), { label: 'Max', usd: maxUsd }]
}

export function buyBlock(lamports: bigint | null, balance: bigint): string | null {
  if (lamports === null) return 'Enter an amount'
  if (lamports < TRADE_MIN_LAMPORTS) return 'Amount too small'
  if (lamports > TRADE_MAX_LAMPORTS) return `Max ${formatSol(TRADE_MAX_LAMPORTS)} SOL per trade`
  if (lamports + BUY_RESERVE_LAMPORTS > balance) return 'Not enough SOL'
  return null
}

export function sellBlock(amount: bigint, balance: bigint): string | null {
  if (amount <= 0n) return 'Nothing to sell'
  if (balance < SELL_FEE_LAMPORTS) return 'Not enough SOL for fees'
  return null
}

export const impactLine = (pct: number) => (pct > 1 ? `Price impact ${pct.toFixed(1)}%` : null)

export const impactBlock = (pct: number) => (pct > MAX_PRICE_IMPACT ? PRICE_IMPACT_TOO_HIGH : null)

/** Carry a minimum output forward so a fresh quote cannot undercut the approved price beyond tolerance. */
export const minOut = (out: bigint) => out - out / 100n
