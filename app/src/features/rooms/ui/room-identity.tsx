import { View } from 'react-native'

import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type RoomIdentityProps = {
  /** The grey lines under the name; an empty one is left out. */
  lines: readonly (string | null | undefined)[]
  /** A dot before the first line: green while the room is live, grey while it is not. Leave out for no dot. */
  live?: boolean
  name: string
  roomId: string
}

/** The top of a room: its poster, its name, and one or two grey lines about it. */
export function RoomIdentity({ lines, live, name, roomId }: RoomIdentityProps) {
  const shown = lines.filter((l): l is string => !!l)
  return (
    <View
      style={{ alignItems: 'center', flexDirection: 'row', gap: 14, paddingHorizontal: TS_GUTTER, paddingVertical: 8 }}
    >
      <TsRoomPoster name={name} radius={14} roomId={roomId} size={64} />
      <View style={{ flex: 1 }}>
        <TsText accessibilityRole="header" numberOfLines={1} variant="heading">
          {name}
        </TsText>
        {shown.map((line, i) => (
          <View key={line} style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            {i === 0 && live !== undefined ? (
              <View style={{ backgroundColor: live ? TS.up : TS.text3, borderRadius: 4, height: 8, width: 8 }} />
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
  )
}
