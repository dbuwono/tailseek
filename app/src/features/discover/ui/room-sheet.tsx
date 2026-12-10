import type { PublicRoom } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { formatDistance } from '@/features/discover/util/format-distance'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { TsLineIcon, type TsPathName } from '@/features/ui/ui/ts-line-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsSheet } from '@/features/ui/ui/ts-sheet'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

/** About how tall the sheet is above the tab bar; the map centres the room in the space above it. */
export const SHEET_HEIGHT = 290

type TileProps = {
  accessibilityLabel?: string
  disabled?: boolean
  icon: TsPathName
  label: string
  onPress?: () => void
  primary?: boolean
}

/** An action as a 64 dp tile, the icon over the label: black for the one primary action, white with a hairline for the rest. */
function Tile({ accessibilityLabel, disabled, icon, label, onPress, primary }: TileProps) {
  return (
    <TsPressScale
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        {
          alignItems: 'center',
          borderRadius: 16,
          flex: 1,
          gap: 4,
          height: 64,
          justifyContent: 'center',
          opacity: disabled ? 0.4 : 1,
        },
        primary
          ? { backgroundColor: TS.primary }
          : { backgroundColor: TS.surface, borderColor: TS.line, borderWidth: 1, boxShadow: TS_CARD_SHADOW },
      ]}
    >
      <TsLineIcon color={primary ? TS.surface : TS.text} name={icon} size={20} />
      <TsText
        className={primary ? 'font-inter-semibold text-ts-surface' : 'font-inter-semibold'}
        style={{ fontSize: 14, lineHeight: 18 }}
      >
        {label}
      </TsText>
    </TsPressScale>
  )
}

type Props = {
  /** Metres to the room's centre, null with no fix. */
  distanceM: number | null
  inside: boolean
  onAllowLocation: () => void
  onClose: () => void
  onJoin: () => void
  onWatch: () => void
  room: PublicRoom
}

/**
 * The preview of one room on the map: its poster, the name, a live line, then the actions as tiles. It slides up and
 * closes by the X, a swipe down, or a tap on the map.
 */
export function RoomSheet({ distanceM, inside, onAllowLocation, onClose, onJoin, onWatch, room }: Props) {
  const router = useRouter()
  const member = useJoinedRoom(room.id).data !== undefined
  const away = distanceM !== null ? formatDistance(distanceM) : null
  const where = member ? "You're in" : inside ? "You're inside" : away
  const watch = <Tile accessibilityLabel={`Watch ${room.name}`} icon="eye" label="Watch" onPress={onWatch} />
  return (
    <TsSheet leading={<TsRoomPoster name={room.name} roomId={room.id} size={72} />} onClose={onClose} title={room.name}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
        <View style={{ backgroundColor: TS.up, borderRadius: 4, height: 8, width: 8 }} />
        <TsText className="text-ts-text-2" numberOfLines={1} style={{ flexShrink: 1, lineHeight: 20 }}>
          {['Live', `${room.memberCount} here`, where].filter(Boolean).join(' · ')}
        </TsText>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {member ? (
          <Tile
            accessibilityLabel={`Open ${room.name}`}
            icon="enter"
            label="Open"
            onPress={() => {
              tapLight()
              router.push({ params: { id: room.id }, pathname: '/room/[id]' })
            }}
            primary
          />
        ) : inside ? (
          <>
            <Tile
              accessibilityLabel={`Join ${room.name}`}
              icon="enter"
              label="Join"
              onPress={() => {
                tapLight()
                onJoin()
              }}
              primary
            />
            {watch}
          </>
        ) : away ? (
          <>
            <Tile
              accessibilityLabel="Join, unavailable: you are not inside"
              disabled
              icon="enter"
              label="Join"
              primary
            />
            {watch}
          </>
        ) : (
          <>
            <Tile icon="locate" label="Allow location" onPress={onAllowLocation} />
            {watch}
          </>
        )}
      </View>
      {member ? null : (
        <TsText variant="meta">
          {inside
            ? 'Your location is shared only when you join.'
            : away
              ? 'Walk in to join. Your location is shared only when you join.'
              : 'Turn on location to join.'}
        </TsText>
      )}
    </TsSheet>
  )
}
