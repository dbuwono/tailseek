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

/**
 * The holdings a member shows in its card to every viewer who may see it: none from a Ghost or with the token switch
 * off, and never a hidden token or a stablecoin.
 */
export function shownHoldings(member: Pick<Member, 'preset' | 'toggles' | 'hiddenTokens' | 'metrics'>): TokenMetrics[] {
  if (member.preset === 'ghost' || !member.toggles.token) return []
  const hidden = new Set(member.hiddenTokens)
  return (member.metrics?.holdings ?? []).filter(
    (holding) => !hidden.has(holding.token) && !STABLE_MINTS.has(holding.token),
  )
}

/** The members with a PnL value. Only they count in the room PnL. */
const priced = (members: Member[]) =>
  members.flatMap(({ profileId, metrics }) => (metrics && metrics.valueUsd > 0 ? [{ profileId, metrics }] : []))

/** The part of each member in the room PnL, by profile. Two equal maps give the same room PnL. */
export const pnlParts = (members: Member[]) =>
  new Map(
    priced(members).map(({ profileId, metrics }) => [profileId, `${metrics.valueUsd}:${metrics.unrealizedPnlUsd}`]),
  )

/**
 * How many members have another part in the room PnL than before: added, removed or changed. It stops counting at
 * `enough`, so a caller that asks only "at least n?" reads a few members of each list.
 */
export function pnlChanges(before: Map<string, string>, after: Map<string, string>, enough = Infinity): number {
  let changes = 0
  for (const [profileId, part] of after) if (before.get(profileId) !== part && ++changes >= enough) return changes
  for (const profileId of before.keys()) if (!after.has(profileId) && ++changes >= enough) return changes
  return changes
}

/**
 * The room numbers. The Shared Bag counts only what the members show in their cards, and averages hold days only of
 * the members who show them (tiers and dip buyers likewise): thus it tells a viewer no more than the cards do, also
 * across two ticks. A token needs 3 such holders. The room PnL counts every member with a PnL value, Ghosts included, because no card shows a
 * PnL in USD; it needs 3 of them and has one decimal. The caller gates its changes and sets Fear & Greed and the
 * pulse.
 */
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

/** The fields of one holding that the owner's switches allow. The token switch is checked by the caller. */
export function visibleHolding(holding: TokenMetrics, toggles: Member['toggles']): Partial<TokenMetrics> {
  const shown: Partial<TokenMetrics> = { token: holding.token, symbol: holding.symbol }
  for (const field of METRIC_FIELDS) if (toggles[field]) Object.assign(shown, { [field]: holding[field] })
  return shown
}

/** The Open fields (name, meet point, pin) need an Open target and a verified viewer (spec section 5.3). */
export const seesOpenFields = (target: Pick<Member, 'preset'>, viewerVerified: boolean) =>
  target.preset === 'open' && viewerVerified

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
