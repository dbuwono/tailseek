import type { Aggregates, SharedToken, Tier, TierCounts, TokenMetrics, VisibleMember } from '@tailseek/sdk'

import { STABLE_MINTS } from '../metrics/holdings'
import { narrativeDna } from '../metrics/metrics'
import type { Member } from './registry'

export const MIN_GROUP = 3
const SHARED_BAG_SIZE = 5
const METRIC_FIELDS = ['portfolioPct', 'holdDays', 'tier', 'drawdown', 'vsEntry', 'dipBuyer', 'neverSold'] as const

const average = (values: number[]) =>
  values.length === 0 ? null : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)

const tierCounts = (tiers: Tier[]) => {
  const counts: TierCounts = {}
  for (const tier of tiers) counts[tier] = (counts[tier] ?? 0) + 1
  return counts
}

/** Exclude hidden holdings from this shared view so downstream aggregates cannot reveal them. */
export function shownHoldings(member: Pick<Member, 'preset' | 'toggles' | 'hiddenTokens' | 'metrics'>): TokenMetrics[] {
  if (member.preset === 'ghost' || !member.toggles.token) return []
  const hidden = new Set(member.hiddenTokens)
  return (member.metrics?.holdings ?? []).filter(
    (holding) => !hidden.has(holding.token) && !STABLE_MINTS.has(holding.token),
  )
}

const priced = (members: Member[]) =>
  members.flatMap(({ profileId, metrics }) => (metrics && metrics.valueUsd > 0 ? [{ profileId, metrics }] : []))

export const pnlParts = (members: Member[]) =>
  new Map(
    priced(members).map(({ profileId, metrics }) => [profileId, `${metrics.valueUsd}:${metrics.unrealizedPnlUsd}`]),
  )

/** Stop once enough contributions differ so routine privacy checks avoid scanning every member. */
export function pnlChanges(before: Map<string, string>, after: Map<string, string>, enough = Infinity): number {
  let changes = 0
  for (const [profileId, part] of after) if (before.get(profileId) !== part && ++changes >= enough) return changes
  for (const profileId of before.keys()) if (!after.has(profileId) && ++changes >= enough) return changes
  return changes
}

/** Aggregate only visible card fields so the Shared Bag cannot reveal hidden holdings. */
export function computeAggregates(members: Member[]): Aggregates {
  const holders = new Map<
    string,
    { symbol: string; count: number; holdDays: number[]; tiers: Tier[]; dips: boolean[] }
  >()
  for (const member of members)
    for (const holding of shownHoldings(member)) {
      const entry = holders.get(holding.token) ?? {
        symbol: holding.symbol,
        count: 0,
        holdDays: [],
        tiers: [],
        dips: [],
      }
      entry.count++
      const { holdDays, tier, dipBuyer } = visibleHolding(holding, member.toggles)
      if (typeof holdDays === 'number') entry.holdDays.push(holdDays)
      if (tier) entry.tiers.push(tier)
      if (typeof dipBuyer === 'boolean') entry.dips.push(dipBuyer)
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
      ...(entry.tiers.length > 0 && { tiers: tierCounts(entry.tiers) }),
      ...(entry.dips.length > 0 && { dipBuyers: entry.dips.filter(Boolean).length }),
    }))

  const measured = priced(members).map(({ metrics }) => metrics)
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

export function visibleHolding(holding: TokenMetrics, toggles: Member['toggles']): Partial<TokenMetrics> {
  const shown: Partial<TokenMetrics> = { token: holding.token, symbol: holding.symbol }
  for (const field of METRIC_FIELDS) if (toggles[field]) Object.assign(shown, { [field]: holding[field] })
  return shown
}

/** Require an Open target and a verified viewer before exposing identity and meeting details. */
export const seesOpenFields = (target: Pick<Member, 'preset'>, viewerVerified: boolean) =>
  target.preset === 'open' && viewerVerified

/** Suppress visibility for blocks and Ghosts so room views cannot bypass their privacy choice. */
export function visibleMember(viewer: Member, target: Member): VisibleMember | null {
  if (viewer.profileId === target.profileId || target.preset === 'ghost') return null
  if (viewer.blocks.has(target.address) || target.blocks.has(viewer.address)) return null
  const { toggles, metrics } = target
  const hidden = new Set(target.hiddenTokens)
  const shown: VisibleMember = {
    address: target.address,
    preset: target.preset,
    verified: target.verified,
    demo: target.demo,
    holdings: shownHoldings(target).map((holding) => visibleHolding(holding, toggles)),
  }
  if (toggles.narrativeDna && metrics)
    shown.narrativeDna = narrativeDna(metrics.dna.filter((item) => !hidden.has(item.token)))
  if (seesOpenFields(target, viewer.verified)) {
    if (toggles.skrName) shown.skrName = target.skrName
    if (toggles.meetPoint && target.meetPoint !== null) shown.meetPoint = target.meetPoint
    if (toggles.pin) shown.pinOn = target.pinAt !== null
  }
  return shown
}
