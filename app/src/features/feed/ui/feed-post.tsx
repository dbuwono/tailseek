import type { BadgeId, FeedItem } from '@tailseek/sdk'
import { Pressable, View } from 'react-native'

import { badgeLabel } from '@/features/card/util/card-view'
import { actorName, eventLine, feedPostLabel, feedSay, heldLine, timeAgo } from '@/features/feed/util/feed-line'
import { useOpenProfile } from '@/features/network/data-access/use-open-profile'
import { useOpenToken } from '@/features/token/data-access/use-open-token'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsCard } from '@/features/ui/ui/ts-card'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsIcon, type TsIconName } from '@/features/ui/ui/ts-icon'
import { TsPrice } from '@/features/ui/ui/ts-price'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'

const BADGE_ICONS: Record<BadgeId, TsIconName> = {
  'different-dna': 'star',
  'diamond-hands': 'diamond',
  'dip-buyer': 'dip',
  'first-handshake': 'handshake',
  'five-hands': 'handshake',
  'met-diamond-hand': 'diamond',
  'shake-25': 'handshake',
  'top-token-trio': 'star',
}

/** The object of a post as an embedded card: the token with its price, the room with its poster, or the badge. */
function Embed({ ago, item }: { ago: string; item: FeedItem }) {
  const openToken = useOpenToken()
  if (item.kind === 'holding') {
    const { change24hPct = null, imageUrl, priceUsd = null } = item.quote ?? {}
    return (
      <TsPressScale
        accessibilityHint="Opens the token"
        accessibilityRole="button"
        onPress={() => openToken(item.token)}
        scale={0.98}
      >
        <TsCard>
          <TsTokenLogo symbol={item.symbol} uri={imageUrl} />
          <View style={{ flex: 1 }}>
            <TsText numberOfLines={1} variant="rowTitle">
              {item.symbol || 'Unknown token'}
            </TsText>
            <TsText numberOfLines={1} variant="meta">
              {heldLine(item.holdDays)}
            </TsText>
          </View>
          {priceUsd != null || change24hPct != null ? (
            <View style={{ alignItems: 'flex-end' }}>
              {priceUsd != null ? <TsPrice usd={priceUsd} /> : null}
              {change24hPct != null ? <TsChange pct={change24hPct} /> : null}
            </View>
          ) : null}
        </TsCard>
      </TsPressScale>
    )
  }
  if (item.kind === 'event') {
    return (
      <TsCard>
        <TsRoomPoster name={item.roomName} roomId={item.roomId} size={56} />
        <View style={{ flex: 1, gap: 6 }}>
          <TsText numberOfLines={1} variant="rowTitle">
            {withoutDemoPrefix(item.roomName)}
          </TsText>
          <TsText numberOfLines={1} variant="meta">
            {eventLine(item.met, ago)}
          </TsText>
        </View>
      </TsCard>
    )
  }
  return (
    <TsCard>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: TS.accentSoft,
          borderRadius: 18,
          height: 36,
          justifyContent: 'center',
          width: 36,
        }}
      >
        <TsIcon color={TS.accent} name={BADGE_ICONS[item.badge]} size={20} />
      </View>
      <View style={{ flex: 1 }}>
        <TsText numberOfLines={1} variant="rowTitle">
          {badgeLabel(item.badge)}
        </TsText>
        <TsText numberOfLines={1} variant="meta">
          Badge
        </TsText>
      </View>
    </TsCard>
  )
}

/**
 * One move of a person in your network, as a full-width post: the avatar, then the name with the seal and the time
 * ago, a short line, and the object as an embedded card. A tap opens the profile. The list draws the hairlines.
 */
export function FeedPost({ item }: { item: FeedItem }) {
  const { actor } = item
  const name = actorName(actor)
  const ago = timeAgo(item.at)
  const openProfile = useOpenProfile()
  return (
    <Pressable
      accessibilityHint="Opens the profile"
      accessibilityLabel={feedPostLabel(item)}
      accessibilityRole="button"
      onPress={() => openProfile(actor.address)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: 12,
        opacity: pressed ? 0.7 : 1,
        paddingBottom: 16,
        paddingHorizontal: TS_GUTTER,
        paddingTop: 14,
      })}
    >
      <TsAvatar address={actor.address} demo={actor.demo} />
      <View style={{ flex: 1 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, height: 20 }}>
          <TsText numberOfLines={1} style={{ flexShrink: 1, fontSize: 15 }} variant="rowTitle">
            {name}
          </TsText>
          {actor.verified ? <TsSeal /> : null}
          {actor.demo ? <TsTag label="DEMO" tone="outline" /> : null}
          {ago ? (
            <TsText className="text-ts-text-2" style={{ fontSize: 14, lineHeight: 20 }}>
              {`· ${ago}`}
            </TsText>
          ) : null}
        </View>
        <TsText style={{ marginTop: 2 }}>{feedSay(item)}</TsText>
        <View style={{ marginTop: 10 }}>
          <Embed ago={ago} item={item} />
        </View>
      </View>
    </Pressable>
  )
}
