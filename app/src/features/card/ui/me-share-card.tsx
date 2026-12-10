import { avatarSvg, type Card, type Profile } from '@tailseek/sdk'
import { View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import {
  ShareBigNumber,
  ShareChip,
  ShareFrame,
  ShareLogo,
  ShareText,
  ShareTokenRow,
} from '@/features/card/ui/share-frame'
import { ellipsify } from '@/features/core/util/ellipsify'
import { VerifiedSeal } from '@/features/pixel/ui/pixel-art'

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
 * The share image of My card: who you are, your network size and your top 3 tokens with their tier. No amount, no
 * share of the bag, and no address unless you have no name.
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
  return (
    <ShareFrame>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
        <SvgXml height={72} width={72} xml={avatarSvg(profile.address)} />
        <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8 }}>
          <ShareText
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            numberOfLines={1}
            style={{ flexShrink: 1, fontSize: 20, lineHeight: 24 }}
          >
            {profile.skrName ?? ellipsify(profile.address, 4)}
          </ShareText>
          {profile.verified ? <VerifiedSeal /> : null}
        </View>
      </View>
      <ShareBigNumber label="CONNECTIONS" value={String(connections)} />
      <View style={{ gap: 4 }}>
        <ShareText style={{ lineHeight: 16 }} variant="label">
          TOP TOKENS
        </ShareText>
        {topHoldings(card).map((h) => (
          <ShareTokenRow
            chip={<ShareChip label={h.tier.toUpperCase()} tone="gold" />}
            key={h.token}
            logo={<ShareLogo onSettled={onLogo} uri={logoOf(card, h.token)} />}
            symbol={h.symbol}
          />
        ))}
      </View>
    </ShareFrame>
  )
}
