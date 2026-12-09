import type { Badge, BadgeId, MetricsStatus, TokenMetrics } from '@tailseek/sdk'

import type { Deps } from '../app'
import { iso } from '../http'

/** The wallet badges that holdings earn: a Diamond token gives `diamond-hands`, a Dip Buyer token `dip-buyer`. */
function walletBadges(holdings: TokenMetrics[]): BadgeId[] {
  return [
    ...(holdings.some((holding) => holding.tier === 'diamond') ? ['diamond-hands' as const] : []),
    ...(holdings.some((holding) => holding.dipBuyer) ? ['dip-buyer' as const] : []),
  ]
}

/** The badges of a profile (spec 5.11). A badge row is unique per profile and badge, so a badge is earned once. */
export function createQuests({ db, now }: Pick<Deps, 'db' | 'now'>) {
  const award = (profileId: string, badge: BadgeId) =>
    db.run('insert or ignore into badges (profile_id, badge_id, earned_at) values (?, ?, ?)', [
      profileId,
      badge,
      iso(now()),
    ])

  return {
    /**
     * Awards the wallet badges that ready metrics earn, then lists every badge of the profile, oldest first. A partial
     * or old read earns nothing, because a partial build uses the reduced tiers.
     */
    badges(profileId: string, status: MetricsStatus, holdings: TokenMetrics[]): Badge[] {
      if (status === 'ready') for (const badge of walletBadges(holdings)) award(profileId, badge)
      return (
        db
          .query('select badge_id, earned_at from badges where profile_id = ? order by earned_at, badge_id')
          .all(profileId) as { badge_id: BadgeId; earned_at: string }[]
      ).map((row) => ({ id: row.badge_id, earnedAt: row.earned_at }))
    },
  }
}
