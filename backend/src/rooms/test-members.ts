import { PRESET_TOGGLES, type TokenMetrics } from '@tailseek/sdk'

import type { Member } from './registry'

/** One holding with every metric set, for tests. */
export const holding = (token: string, holdDays: number | null = 100): TokenMetrics => ({
  token,
  symbol: token.toUpperCase(),
  portfolioPct: 25,
  holdDays,
  drawdown: 0.4,
  vsEntry: 1.5,
  dipBuyer: true,
  neverSold: true,
  tier: 'rock',
})

/** A room member for tests: Social preset, unverified, no metrics, unless `patch` says otherwise. */
export function member(profileId: string, patch: Partial<Member> = {}): Member {
  const preset = patch.preset ?? 'social'
  return {
    profileId,
    address: `addr-${profileId}`,
    verified: false,
    demo: false,
    skrName: `${profileId}.skr`,
    preset,
    toggles: PRESET_TOGGLES[preset],
    hiddenTokens: [],
    meetPoint: null,
    blocks: new Set(),
    metrics: null,
    lastSeen: 0,
    pinAt: null,
    ...patch,
  }
}
