import { avatarSvg, type FeedItem } from '@tailseek/sdk'
import { Image, Pressable, View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import { ellipsify } from '@/features/core/util/ellipsify'
import { feedSentence, timeAgo } from '@/features/feed/util/feed-line'
import { quoteLabel, quoteTone } from '@/features/holdings/util/quote'
import { useOpenProfile } from '@/features/network/data-access/use-open-profile'
import { VerifiedSeal } from '@/features/pixel/ui/pixel-art'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

/**
 * One move of a person in your network: avatar, name, seal, the time ago, and what they did. A holding with a quote
 * adds the token's logo and its market price. A tap opens the profile. 64 dp tall at least; the parent gives the side
 * padding.
 */
export function FeedRow({ item }: { item: FeedItem }) {
  const { actor } = item
  const name = actor.skrName ?? ellipsify(actor.address, 4)
  const sentence = feedSentence(item)
  const ago = timeAgo(item.at)
  const quote = item.kind === 'holding' ? item.quote : null
  const price = quote ? quoteLabel(quote) : null
  const openProfile = useOpenProfile()
  return (
    <Pressable
      accessibilityHint="Opens the profile"
      accessibilityLabel={[`${name}${actor.verified ? ', verified Seeker,' : ''} ${sentence}`, ago, price]
        .filter(Boolean)
        .join('. ')}
      accessibilityRole="button"
      className="flex-row items-center gap-3 py-3"
      onPress={() => openProfile(actor.address)}
    >
      <SvgXml height={40} width={40} xml={avatarSvg(actor.address)} />
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-2">
          <PixelText numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </PixelText>
          {actor.verified ? <VerifiedSeal /> : null}
          <PixelText className="flex-1 text-right" numberOfLines={1} style={{ color: PX.dim }} variant="small">
            {ago}
          </PixelText>
        </View>
        <PixelText numberOfLines={1} variant="small">
          {sentence}
        </PixelText>
        {quote && (quote.imageUrl || price) ? (
          <View className="flex-row items-center gap-2 pt-1.5">
            {quote.imageUrl ? (
              <Image
                accessibilityIgnoresInvertColors
                source={{ uri: quote.imageUrl }}
                style={{ height: 16, width: 16 }}
              />
            ) : null}
            {price ? <PixelChip label={price} tone={quoteTone(quote.change24hPct)} /> : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  )
}
