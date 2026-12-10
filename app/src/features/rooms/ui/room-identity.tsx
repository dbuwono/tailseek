import { View } from 'react-native'

import { RoomAbout } from '@/features/rooms/ui/room-about'
import { TsBlip } from '@/features/ui/ui/ts-blip'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'

type RoomIdentityProps = {
  /** The host's description, under the row; left out when there is none. */
  description?: string | null
  /** The grey lines under the name; an empty one is left out. */
  lines: readonly (string | null | undefined)[]
  /** Before the first line: the jade blip while the room is live, a grey dot while it is not. Leave out for no dot. */
  live?: boolean
  name: string
  roomId: string
}

/** The top of a room: its poster, its name, one or two grey lines about it, then its description. */
export function RoomIdentity({ description, lines, live, name, roomId }: RoomIdentityProps) {
  const shown = lines.filter((l): l is string => !!l)
  return (
    <View style={{ gap: 4, paddingBottom: description ? 8 : 0 }}>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          gap: 14,
          paddingHorizontal: TS_GUTTER,
          paddingVertical: 8,
        }}
      >
        <TsRoomPoster name={name} radius={14} roomId={roomId} size={64} />
        <View style={{ flex: 1 }}>
          <TsText accessibilityRole="header" numberOfLines={1} variant="heading">
            {withoutDemoPrefix(name)}
          </TsText>
          {shown.map((line, i) => (
            <View key={i} style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
              {i === 0 && live !== undefined ? (
                live ? (
                  <TsBlip />
                ) : (
                  <View style={{ backgroundColor: TS.text3, borderRadius: 4, height: 8, width: 8 }} />
                )
              ) : null}
              <TsText
                className="text-ts-text-2"
                numberOfLines={2}
                style={{ flexShrink: 1, fontSize: 14, lineHeight: 20 }}
              >
                {line}
              </TsText>
            </View>
          ))}
        </View>
      </View>
      {description ? <RoomAbout key={description} text={description} /> : null}
    </View>
  )
}
