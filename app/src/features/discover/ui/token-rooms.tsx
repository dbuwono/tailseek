import type { PublicRoom } from '@tailseek/sdk'
import { ScrollView, View } from 'react-native'
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated'

import { PeekRow } from '@/features/discover/ui/nearest-peek'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

/** A peek row and the gap under it. */
const ROW = 76
const GAP = 12
/** Two and a half rows, so a longer list shows it scrolls and the map keeps most of the screen. */
const LIST_MAX = ROW * 2.5 + GAP * 2

type Props = {
  distances: ReadonlyMap<string, number>
  insideIds: ReadonlySet<string>
  logo?: string | null
  onJoin: (roomId: string) => void
  onOpen: (roomId: string) => void
  /** The rooms with the token on top, nearest first. */
  rooms: readonly PublicRoom[]
  symbol: string
}

/** The bottom panel while the map is filtered by a token: "BONK rooms / 4", then all of them, nearest first. */
export function TokenRooms({ distances, insideIds, logo, onJoin, onOpen, rooms, symbol }: Props) {
  return (
    <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} style={{ gap: 12 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: TS_GUTTER }}>
        <TsTokenLogo size={24} symbol={symbol} uri={logo} />
        <TsText accessibilityRole="header" variant="heading">
          {`${symbol} rooms`}
          <TsText className="text-ts-text-2" variant="heading">{` / ${rooms.length}`}</TsText>
        </TsText>
      </View>
      {rooms.length === 0 ? (
        <TsText style={{ paddingHorizontal: TS_GUTTER }} variant="meta">
          None on the map yet.
        </TsText>
      ) : (
        <ScrollView contentContainerStyle={{ gap: GAP }} style={{ flexGrow: 0, maxHeight: LIST_MAX }}>
          {rooms.map((room) => (
            <PeekRow
              distanceM={distances.get(room.id)}
              inside={insideIds.has(room.id)}
              key={room.id}
              onJoin={() => onJoin(room.id)}
              onOpen={() => onOpen(room.id)}
              room={room}
            />
          ))}
        </ScrollView>
      )}
    </Animated.View>
  )
}
