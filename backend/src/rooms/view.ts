import type { Aggregates, SharedToken, TokenMetrics, VisibleMember } from '@tailseek/sdk'

import { STABLE_MINTS } from '../metrics/holdings'
import { narrativeDna } from '../metrics/metrics'
import type { Member } from './registry'

export const MIN_GROUP = 3
const SHARED_BAG_SIZE = 5
const METRIC_FIELDS = ['portfolioPct', 'holdDays', 'tier', 'drawdown', 'vsEntry', 'dipBuyer', 'neverSold'] as const

const average = (values: number[]) =>
  values.length === 0 ? null : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)

/**
 * The room numbers. Ghost members and hidden tokens count here, because no number names a person: a token needs 3
 * holders to show, and the room PnL needs 3 members with a PnL row (one decimal). The caller sets Fear & Greed; Pulse
 * comes with B5.
 */
export function computeAggregates(members: Member[]): Aggregates {
  const holders = new Map<string, { symbol: string; count: number; holdDays: number[] }>()
  for (const holding of members.flatMap((member) => member.metrics?.holdings ?? [])) {
    const entry = holders.get(holding.token) ?? { symbol: holding.symbol, count: 0, holdDays: [] }
    entry.count++
    if (holding.holdDays !== null) entry.holdDays.push(holding.holdDays)
    holders.set(holding.token, entry)
  }
  const sharedBag: SharedToken[] = [...holders]
    .filter(([, entry]) => entry.count >= MIN_GROUP)
    .sort(([tokenA, a], [tokenB, b]) => b.count - a.count || tokenA.localeCompare(tokenB))
    .slice(0, SHARED_BAG_SIZE)
    .map(([token, entry]) => ({
      token,
      symbol: entry.symbol,
      holders: entry.count,
      avgHoldDays: average(entry.holdDays),
    }))

  const measured = members.flatMap(({ metrics }) => (metrics && metrics.valueUsd > 0 ? [metrics] : []))
  const pnl = measured.reduce((sum, metrics) => sum + metrics.unrealizedPnlUsd, 0)
  const cost = measured.reduce((sum, metrics) => sum + metrics.valueUsd - metrics.unrealizedPnlUsd, 0)
  return {
    memberCount: members.length,
    ghostCount: members.filter((member) => member.preset === 'ghost').length,
    sharedBag,
    roomPnlPct: measured.length >= MIN_GROUP && cost > 0 ? Math.round((pnl / cost) * 1000) / 10 : null,
    fearGreed: null,
    pulsePct: null,
  }
}

/** The fields of one holding that the owner's switches allow. The token switch is checked by the caller. */
function visibleHolding(holding: TokenMetrics, toggles: Member['toggles']): Partial<TokenMetrics> {
  const shown: Partial<TokenMetrics> = { token: holding.token, symbol: holding.symbol }
  for (const field of METRIC_FIELDS) if (toggles[field]) Object.assign(shown, { [field]: holding[field] })
  return shown
}

/**
 * The target as the viewer sees it, or null when the viewer sees nothing: the viewer itself, a Ghost, or a pair where
 * either side blocked the other. The Open fields need an Open target and a verified viewer (spec section 5.3).
 */
export function visibleMember(viewer: Member, target: Member): VisibleMember | null {
  if (viewer.profileId === target.profileId || target.preset === 'ghost') return null
  if (viewer.blocks.has(target.address) || target.blocks.has(viewer.address)) return null
  const { toggles, metrics } = target
  const hidden = new Set(target.hiddenTokens)
  const shown: VisibleMember = {
    address: target.address,
    preset: target.preset,
    verified: target.verified,
    holdings: toggles.token
      ? (metrics?.holdings ?? [])
          .filter((holding) => !hidden.has(holding.token) && !STABLE_MINTS.has(holding.token))
          .map((holding) => visibleHolding(holding, toggles))
      : [],
  }
  if (toggles.narrativeDna && metrics)
    shown.narrativeDna = narrativeDna(metrics.dna.filter((item) => !hidden.has(item.token)))
  if (target.preset === 'open' && viewer.verified) {
    if (toggles.skrName) shown.skrName = target.skrName
    if (toggles.meetPoint && target.meetPoint !== null) shown.meetPoint = target.meetPoint
    if (toggles.pin) shown.pinOn = target.pinAt !== null
  }
  return shown
}
