import type { Room, VisibleMember } from '@tailseek/sdk'
import { Pressable, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'

import { PixelAvatar } from '@/features/discover/ui/pixel-avatar'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import type { Pins } from '@/features/rooms/data-access/use-room-socket'
import { memberName } from '@/features/rooms/util/member-name'
import { radarPlaces } from '@/features/rooms/util/radar'

const HIT = 44
const AVATAR = 28

type Props = {
  ghostCount: number
  members: VisibleMember[]
  onSelect: (address: string) => void
  pins: Pins
  room: Room
}

/** The radar: you at the centre, pinned Open members by their pin, everyone else on the outer ring. */
export function RoomRadar({ ghostCount, members, onSelect, pins, room }: Props) {
  const places = radarPlaces(members, pins, room.radiusM)
  const onRing = members.some((m) => m.preset !== 'open' || pins[m.address] === undefined)
  return (
    <PixelPanel>
      <View className="items-center gap-2 p-3">
        <View style={{ aspectRatio: 1, width: '100%' }}>
          <Svg height="100%" viewBox="0 0 100 100" width="100%">
            <Circle cx={50} cy={50} fill="none" r={48} stroke={PX.magenta} strokeOpacity={0.3} strokeWidth={1.5} />
            <Circle cx={50} cy={50} fill="none" r={24} stroke={PX.magenta} strokeOpacity={0.15} strokeWidth={1} />
            <Circle cx={50} cy={50} fill={PX.amber} r={3} />
          </Svg>
          <PixelText
            style={{
              color: PX.amber,
              fontSize: 10,
              left: 0,
              position: 'absolute',
              right: 0,
              textAlign: 'center',
              top: '53%',
            }}
            variant="label"
          >
            YOU
          </PixelText>
          {members.map((m) => {
            const p = places.get(m.address)!
            return (
              <Pressable
                accessibilityLabel={`${memberName(m)}, ${m.preset}`}
                accessibilityRole="button"
                key={m.address}
                onPress={() => onSelect(m.address)}
                style={{
                  alignItems: 'center',
                  height: HIT,
                  justifyContent: 'center',
                  left: `${((p.x + 1) / 2) * 96 + 2}%`,
                  marginLeft: -HIT / 2,
                  marginTop: -HIT / 2,
                  position: 'absolute',
                  top: `${((p.y + 1) / 2) * 96 + 2}%`,
                  width: HIT,
                }}
              >
                <PixelAvatar seed={m.address} size={AVATAR} />
              </Pressable>
            )
          })}
        </View>
        {members.length === 0 ? <PixelText variant="small">Nobody visible yet.</PixelText> : null}
        {onRing ? (
          <PixelText style={{ color: PX.dim }} variant="small">
            On the ring: here, spot hidden
          </PixelText>
        ) : null}
        {ghostCount > 0 ? (
          <PixelText
            style={{ color: PX.dim }}
            variant="small"
          >{`+${ghostCount} ${ghostCount === 1 ? 'ghost' : 'ghosts'}`}</PixelText>
        ) : null}
      </View>
    </PixelPanel>
  )
}
