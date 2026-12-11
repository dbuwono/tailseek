import type { Badge, BadgeId, MetricsStatus, ProfileCard } from '@tailseek/sdk'

import { toProfile, type ProfileRow } from '../auth/profiles'
import type { WalletMetrics } from '../metrics/engine'
import { narrativeDna } from '../metrics/metrics'
import { shownHoldings, visibleHolding } from '../rooms/view'

/** Build profile and feed cards with the same visibility checks so neither leaks hidden holdings. */
export function cardOf(
  row: ProfileRow,
  { status, metrics }: { status: MetricsStatus; metrics: WalletMetrics | null },
  badges: Badge[],
): ProfileCard | null {
  const { preset, toggles, hiddenTokens } = toProfile(row)
  if (preset === 'ghost') return null
  const shown = shownHoldings({ preset, toggles, hiddenTokens, metrics })
  const hidden = new Set(hiddenTokens)
  const earnedNow = (badge: Badge) =>
    badge.id === 'diamond-hands'
      ? toggles.tier && shown.some((holding) => holding.tier === 'diamond')
      : badge.id === 'dip-buyer'
        ? toggles.dipBuyer && shown.some((holding) => holding.dipBuyer)
        : true
  return {
    holdings: shown.map((holding) => visibleHolding(holding, toggles)),
    narrativeDna:
      toggles.narrativeDna && metrics ? narrativeDna(metrics.dna.filter((item) => !hidden.has(item.token))) : [],
    badges: badges.filter(earnedNow),
    metricsStatus: status,
  }
}

/** Treat wallet badges as card data because they can disclose hidden holding metrics. */
const WALLET_BADGES: ReadonlySet<BadgeId> = new Set(['diamond-hands', 'dip-buyer'])

/** Keep handshake and quest badges visible because they do not expose otherwise hidden wallet fields. */
export function shownBadges(card: ProfileCard | null, badges: Badge[]): Badge[] {
  return badges.filter((badge) => !WALLET_BADGES.has(badge.id) || card?.badges.some(({ id }) => id === badge.id))
}
