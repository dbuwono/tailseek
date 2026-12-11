import type { Card, Profile } from '@tailseek/sdk'
import { View } from 'react-native'

import {
  SHARE,
  ShareBigNumber,
  ShareFrame,
  ShareLabel,
  ShareLogo,
  ShareText,
  ShareTokenRow,
} from '@/features/card/ui/share-frame'
import { badgeIcon } from '@/features/card/util/card-view'
import { ellipsify } from '@/features/core/util/ellipsify'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsSeal } from '@/features/ui/ui/ts-seal'

/** The top 3 holdings of a card for the share image, biggest share of the bag first. The share itself is not shown. */
function topHoldings(card: Card) {
  return [...card.holdings].sort((a, b) => (b.portfolioPct ?? -1) - (a.portfolioPct ?? -1)).slice(0, 3)
}

const logoOf = (card: Card, token: string) => card.quotes.find((q) => q.token === token)?.imageUrl

/** How many remote logos the share image waits for. */
export const meLogoCount = (card: Card) => topHoldings(card).filter((h) => logoOf(card, h.token)).length

/** What a screen reader says for the image. */
export function meShareSummary(card: Card, profile: Profile, connections: number) {
  const name = profile.skrName ?? ellipsify(profile.address, 4)
  const tokens = topHoldings(card).map((h) => h.symbol)
  return `${name} on Tailseek. ${connections} ${connections === 1 ? 'connection' : 'connections'}. Top tokens: ${tokens.join(', ')}.`
}

/**
 * The share image of My card: who you are, your network size, up to three badges and your top 3 tokens with their
 * tier. No amount, no share of the bag, and no address unless you have no name.
 */
export function MeShareCard({
  card,
  connections,
  onLogo,
  profile,
}: {
  card: Card
  connections: number
  onLogo: () => void
  profile: Profile
}) {
  const badges = card.badges.slice(0, 3)
  return (
    <ShareFrame label="My card">
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 14, paddingTop: 28 }}>
        <TsAvatar address={profile.address} size={56} />
        <View style={{ flex: 1 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <ShareText
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              numberOfLines={1}
              style={{ flexShrink: 1, fontSize: 22, letterSpacing: -0.77, lineHeight: 28 }}
              weight="display"
            >
              {profile.skrName ?? ellipsify(profile.address, 4)}
            </ShareText>
            {profile.verified ? <TsSeal size={18} /> : null}
          </View>
          {profile.verified ? (
            <ShareText style={{ color: SHARE.text2, fontSize: 14, lineHeight: 20 }}>Verified Seeker</ShareText>
          ) : null}
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', flexDirection: 'row', gap: 16, paddingTop: 28 }}>
        <View style={{ flex: 1 }}>
          <ShareBigNumber label="Connections" value={String(connections)} />
        </View>
        {badges.length > 0 ? (
          <View style={{ paddingBottom: 12 }}>
            <ShareLabel>Badges</ShareLabel>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              {badges.map((b) => (
                <View
                  key={b.id}
                  style={{
                    alignItems: 'center',
                    backgroundColor: SHARE.fill,
                    borderRadius: 20,
                    height: 40,
                    justifyContent: 'center',
                    width: 40,
                  }}
                >
                  <TsIcon color={SHARE.accent} name={badgeIcon(b.id)} size={20} />
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>
      <View style={{ paddingBottom: 3, paddingTop: 24 }}>
        <View style={{ backgroundColor: SHARE.line, height: 1, marginBottom: 8 }} />
        <ShareLabel>Top tokens</ShareLabel>
      </View>
      {topHoldings(card).map((h) => (
        <ShareTokenRow
          height={46}
          key={h.token}
          logo={<ShareLogo onSettled={onLogo} symbol={h.symbol} uri={logoOf(card, h.token)} />}
          right={
            <ShareText
              style={{ color: h.tier === 'diamond' ? SHARE.accent : SHARE.text2, fontSize: 15, lineHeight: 20 }}
              weight="medium"
            >
              {h.tier[0].toUpperCase() + h.tier.slice(1)}
            </ShareText>
          }
          symbol={h.symbol}
        />
      ))}
    </ShareFrame>
  )
}
