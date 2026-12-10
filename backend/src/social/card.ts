import type { Badge, BadgeId, MetricsStatus, ProfileCard } from '@tailseek/sdk'

import { toProfile, type ProfileRow } from '../auth/profiles'
import type { WalletMetrics } from '../metrics/engine'
import { narrativeDna } from '../metrics/metrics'
import { shownHoldings, visibleHolding } from '../rooms/view'

/**
 * The card rule (spec 3.1), in one place for the profile and the feed: the card of a person outside a room, from their
 * current preset and switches and the cached metrics. A Ghost has none. A holding keeps only the fields its switches
 * allow, and a hidden token or a stablecoin is out (the filter of the room card). A wallet badge shows only when the
 * shown holdings still earn it, so a hidden tier hides `diamond-hands`.
 */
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

/** The badges that holdings earn: card data, so only the card rule shows them. The others (handshakes, quests) are not. */
const WALLET_BADGES: ReadonlySet<BadgeId> = new Set(['diamond-hands', 'dip-buyer'])

/**
 * The badges of a person that show outside a room: the wallet badges as the card shows them (none for a Ghost, whose
 * card is null), and every handshake or quest badge, a Ghost included.
 */
export function shownBadges(card: ProfileCard | null, badges: Badge[]): Badge[] {
  return badges.filter((badge) => !WALLET_BADGES.has(badge.id) || card?.badges.some(({ id }) => id === badge.id))
}
