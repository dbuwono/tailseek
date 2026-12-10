import { avatarSvg, type FeedItem } from '@tailseek/sdk'
import type { PropsWithChildren } from 'react'
import { Image, Pressable, View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import { badgeLabel } from '@/features/card/util/card-view'
import { ellipsify } from '@/features/core/util/ellipsify'
import { feedSentence, timeAgo } from '@/features/feed/util/feed-line'
import { formatChange, quoteLabel, quoteTone } from '@/features/holdings/util/quote'
import { useOpenProfile } from '@/features/network/data-access/use-open-profile'
import { PixelIcon, VerifiedSeal } from '@/features/pixel/ui/pixel-art'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

/** The mark on the avatar's corner, one per kind of move. */
const KIND = {
  badge: { color: PX.lilac, icon: 'star' },
  event: { color: PX.mint, icon: 'rooms' },
  holding: { color: PX.sun, icon: 'coin' },
} as const

const CHANGE = { coral: PX.coral, green: PX.green, plain: PX.lavender } as const

/** A 24 dp raised box on the action line: the token, or the met count. */
function Pill({ children }: PropsWithChildren) {
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: PX.raised,
        flexDirection: 'row',
        flexShrink: 1,
        gap: 6,
        height: 24,
        paddingHorizontal: 6,
      }}
    >
      {children}
    </View>
  )
}

/** What they did, with the object set apart: a token pill, a gold room name, or the badge as the card shows it. */
function Action({ item }: { item: FeedItem }) {
  if (item.kind === 'holding') {
    const change = item.quote?.change24hPct ?? null
    return (
      <>
        <PixelText variant="small">started holding</PixelText>
        <Pill>
          {item.quote?.imageUrl ? (
            <Image
              accessibilityIgnoresInvertColors
              source={{ uri: item.quote.imageUrl }}
              style={{ borderRadius: 8, height: 16, width: 16 }}
            />
          ) : (
            <PixelIcon color={PX.sun} name="coin" scale={16 / 9} />
          )}
          <PixelText
            numberOfLines={1}
            style={{ color: PX.cream, flexShrink: 1, fontFamily: 'PixelifySans-Bold' }}
            variant="small"
          >
            {item.symbol || 'a token'}
          </PixelText>
          {change != null ? (
            <PixelText style={{ color: CHANGE[quoteTone(change)] }} variant="small">
              {formatChange(change)}
            </PixelText>
          ) : null}
        </Pill>
      </>
    )
  }
  if (item.kind === 'event') {
    return (
      <>
        <PixelText variant="small">was at</PixelText>
        <PixelText numberOfLines={1} style={{ color: PX.gold, flexShrink: 1 }} variant="small">
          {item.roomName}
        </PixelText>
        {item.met > 0 ? (
          <View>
            <Pill>
              <PixelText style={{ color: PX.dim }} variant="small">{`met ${item.met}`}</PixelText>
            </Pill>
          </View>
        ) : null}
      </>
    )
  }
  return (
    <>
      <PixelText variant="small">earned</PixelText>
      <View>
        <PixelChip label={badgeLabel(item.badge).toUpperCase()} tone="violet" />
      </View>
    </>
  )
}

/**
 * One move of a person in your network, as a card: the avatar with the kind of move on its corner, the name, seal and
 * time ago, then what they did. A tap opens the profile. The parent gives the side padding and the gap between cards.
 */
export function FeedCard({ item }: { item: FeedItem }) {
  const { actor } = item
  const name = actor.skrName ?? ellipsify(actor.address, 4)
  const ago = timeAgo(item.at)
  const price = item.kind === 'holding' && item.quote ? quoteLabel(item.quote) : null
  const kind = KIND[item.kind]
  const openProfile = useOpenProfile()
  return (
    <Pressable
      accessibilityHint="Opens the profile"
      accessibilityLabel={[`${name}${actor.verified ? ', verified Seeker,' : ''} ${feedSentence(item)}`, ago, price]
        .filter(Boolean)
        .join('. ')}
      accessibilityRole="button"
      onPress={() => openProfile(actor.address)}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <PixelPanel style={{ alignItems: 'center', flexDirection: 'row', gap: 12, padding: 12 }}>
        <View>
          <SvgXml height={40} width={40} xml={avatarSvg(actor.address)} />
          <View
            style={{
              alignItems: 'center',
              backgroundColor: PX.ink,
              borderColor: PX.edge,
              borderWidth: 2,
              bottom: -6,
              height: 20,
              justifyContent: 'center',
              position: 'absolute',
              right: -6,
              width: 20,
            }}
          >
            <PixelIcon color={kind.color} name={kind.icon} scale={4 / 3} />
          </View>
        </View>
        <View className="flex-1 gap-1">
          <View className="flex-row items-center gap-2">
            <PixelText numberOfLines={1} style={{ flexShrink: 1 }}>
              {name}
            </PixelText>
            {actor.verified ? <VerifiedSeal /> : null}
            <PixelText className="flex-1 text-right" numberOfLines={1} style={{ color: PX.dim }} variant="small">
              {ago}
            </PixelText>
          </View>
          <View className="flex-row items-center gap-2" style={{ minHeight: 24 }}>
            <Action item={item} />
          </View>
        </View>
      </PixelPanel>
    </Pressable>
  )
}
