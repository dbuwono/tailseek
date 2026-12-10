import type { PickerHolding, VisibleMember } from '@tailseek/sdk'
import { useEffect, useMemo, useState } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated'
import Svg, { Circle, Path } from 'react-native-svg'

import type { RoomWaves } from '@/features/rooms/data-access/use-room-waves'
import { memberLine } from '@/features/rooms/util/member-line'
import { memberName } from '@/features/rooms/util/member-name'
import { radarPick, spreadAngles } from '@/features/rooms/util/people-radar'
import { ownTokens, sharedWith } from '@/features/rooms/util/shared-tokens'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TS_SPRING, TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsText } from '@/features/ui/ui/ts-text'
import { avatarLook } from '@/features/ui/util/avatar-look'
import { tapSelection } from '@/features/ui/util/haptics'
import { tsHash } from '@/features/ui/util/ts-hash'
import { TS } from '@/features/ui/util/ts-colors'

const SIZE = 340
const C = SIZE / 2
/** Each ring: its radius, the size of what sits on it, and the clear space kept between two neighbours. */
const RINGS = {
  best: { between: 8, label: 'Best match', r: 62, size: 44 },
  room: { between: 4, label: 'In the room', r: 160, size: 10 },
  some: { between: 8, label: 'Some in common', r: 112, size: 38 },
} as const
/** A face on the outer ring of a small room. */
const ROOM_FACE = 30
const ME = 52
const STAGGER_MS = 40

const SWEEP_DEG = 70
const SWEEP_STEPS = 14
const point = (deg: number) => `${C + C * Math.cos((deg * Math.PI) / 180)} ${C + C * Math.sin((deg * Math.PI) / 180)}`
/** The jade wedge as thin slices that fade from the leading edge back; SVG has no conic blend. */
const SWEEP = Array.from({ length: SWEEP_STEPS }, (_, i) => {
  const step = SWEEP_DEG / SWEEP_STEPS
  // Half a degree of overlap, so no hairline shows between two slices.
  return {
    d: `M${C} ${C} L${point(-(i + 1) * step)} A${C} ${C} 0 0 1 ${point(-i * step + 0.5)} Z`,
    opacity: 0.16 * (1 - i / SWEEP_STEPS),
  }
})

/** The slow jade sweep: one turn every 6 s. It is only mounted when Reduce Motion is off. */
function Sweep() {
  const turn = useSharedValue(0)
  useEffect(() => {
    turn.set(withRepeat(withTiming(360, { duration: 6000, easing: Easing.linear }), -1))
    return () => cancelAnimation(turn)
  }, [turn])
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }))
  return (
    <Animated.View pointerEvents="none" style={[{ height: SIZE, position: 'absolute', width: SIZE }, style]}>
      <Svg height={SIZE} width={SIZE}>
        {SWEEP.map((s) => (
          <Path d={s.d} fill={TS.accent} fillOpacity={s.opacity} key={s.d} />
        ))}
      </Svg>
    </Animated.View>
  )
}

type Placed = { member: VisibleMember; met: boolean; size: number; waved: boolean; x: number; y: number }

type Props = {
  /** Your own address, for the orb in the centre. */
  me?: string
  members: VisibleMember[]
  /** Your own tokens; undefined while they load. */
  mine?: readonly PickerHolding[]
  /** The "+N more" chip: shows the list. */
  onMore: () => void
  onSelect: (address: string) => void
  waves: RoomWaves
}

/**
 * Everyone you can see in the room around you: best matches as large orbs on the inner ring, people with a token or two
 * in common on the middle ring, the rest on the outer ring (small faces in a small room, dots in a crowd), and a "+N more" chip. An angle is a hash
 * of the address and never a direction. A tap on an orb opens the card. The orbs spring in one after another when the
 * radar first shows and a new person pops in; with Reduce Motion nothing sweeps or springs. Until your own
 * tokens have loaded it is the rings and you, so the first people shown are already on their rings.
 */
export function RoomRadar({ me, mine, ...people }: Props) {
  const reduce = useReducedMotion()
  return (
    <View style={{ alignSelf: 'center', height: SIZE, marginBottom: 8, marginTop: 28, width: SIZE }}>
      {reduce ? null : <Sweep />}
      <Svg height={SIZE} pointerEvents="none" style={{ position: 'absolute' }} width={SIZE}>
        <Circle cx={C} cy={C} fill="none" r={RINGS.best.r} stroke={TS.fill2} />
        <Circle cx={C} cy={C} fill="none" r={RINGS.some.r} stroke={TS.fill2} />
        <Circle cx={C} cy={C} fill="none" r={RINGS.room.r} stroke={TS.fill2} strokeDasharray="3 3" />
      </Svg>
      {Object.values(RINGS).map((ring) => (
        <TsText
          className="font-inter-semibold text-ts-text-3"
          key={ring.label}
          style={{
            backgroundColor: TS.bg,
            fontSize: 10,
            left: C + 4,
            lineHeight: 14,
            paddingHorizontal: 4,
            position: 'absolute',
            top: C - ring.r - 7,
          }}
        >
          {ring.label}
        </TsText>
      ))}
      {me ? (
        <View
          style={{
            borderColor: TS.primary,
            borderRadius: ME / 2,
            borderWidth: 3,
            height: ME,
            left: C - ME / 2,
            position: 'absolute',
            top: C - ME / 2,
            width: ME,
          }}
        >
          <TsAvatar address={me} size={ME - 6} />
        </View>
      ) : null}
      {mine ? <RadarPeople mine={mine} {...people} /> : null}
    </View>
  )
}

/** The people of the radar: the dots, the faces with their badges, and the "+N more" chip. */
function RadarPeople({
  members,
  mine,
  onMore,
  onSelect,
  waves,
}: Omit<Props, 'me' | 'mine'> & { mine: readonly PickerHolding[] }) {
  const reduce = useReducedMotion()
  const { incoming, me: self, waves: all } = waves
  const { dots, faces, more } = useMemo(() => {
    // One pass over the waves and one over your tokens, so a member costs only its own tokens.
    const met = new Set(all.flatMap((w) => (w.status === 'accepted' ? [w.from === self ? w.to : w.from] : [])))
    const wavers = new Set(incoming.map((w) => w.from))
    const own = ownTokens(mine)
    const pick = radarPick(
      members.map((member) => ({
        address: member.address,
        common: sharedWith(own, member.holdings).length,
        member,
        waved: wavers.has(member.address) && !met.has(member.address),
      })),
    )
    const place = (ring: keyof typeof RINGS, people: typeof pick.best, size: number = RINGS[ring].size): Placed[] => {
      const { between, r } = RINGS[ring]
      const angles = spreadAngles(
        people.map((p) => p.address),
        (size + between) / r,
      )
      return people.map((p, i) => {
        // A dot sits a little in or out of its ring, so the outer ring reads as a crowd and not as a chain.
        const at = ring === 'room' && size === RINGS.room.size ? r + ((tsHash(p.address) >>> 9) % 13) - 6 : r
        return {
          member: p.member,
          met: met.has(p.address),
          size,
          waved: p.waved,
          x: C + at * Math.cos(angles[i]!),
          y: C + at * Math.sin(angles[i]!),
        }
      })
    }
    return {
      dots: place('room', pick.dots),
      faces: [...place('best', pick.best), ...place('some', pick.some), ...place('room', pick.room, ROOM_FACE)],
      more: pick.more,
    }
  }, [all, incoming, members, mine, self])
  // Who was here when the radar first showed: they come in one after another, anyone later pops in at once.
  const [first] = useState(() => new Map([...faces, ...dots].map((p, i) => [p.member.address, i])))
  const entering = (address: string) =>
    reduce
      ? undefined
      : ZoomIn.springify()
          .damping(14)
          .stiffness(220)
          .delay((first.get(address) ?? 0) * STAGGER_MS)
  const layout = reduce
    ? undefined
    : LinearTransition.springify().damping(TS_SPRING.damping).stiffness(TS_SPRING.stiffness)

  return (
    <>
      {dots.map(({ member, x, y }) => (
        <Animated.View
          accessibilityElementsHidden
          entering={entering(member.address)}
          importantForAccessibility="no-hide-descendants"
          key={member.address}
          layout={layout}
          pointerEvents="none"
          style={{
            backgroundColor: avatarLook(member.address, member.demo).from,
            borderColor: TS.surface,
            borderRadius: 5,
            borderWidth: 2,
            height: 10,
            left: x - 5,
            position: 'absolute',
            top: y - 5,
            width: 10,
          }}
        />
      ))}
      {faces.map(({ member, met, size, waved, x, y }) => {
        const says = [
          memberName(member),
          memberLine(member, mine),
          member.verified ? 'verified' : null,
          met ? 'met' : null,
          waved ? 'waved at you' : null,
        ]
        return (
          <Animated.View
            entering={entering(member.address)}
            key={member.address}
            layout={layout}
            style={{ height: size, left: x - size / 2, position: 'absolute', top: y - size / 2, width: size }}
          >
            <TsPressScale
              accessibilityHint="Opens the card"
              accessibilityLabel={says.filter((s) => s !== null).join(', ')}
              accessibilityRole="button"
              hitSlop={(44 - size) / 2}
              onPress={() => {
                tapSelection()
                onSelect(member.address)
              }}
              scale={0.92}
              style={{ borderRadius: size / 2, boxShadow: '0 4px 12px rgba(10,11,13,0.14)' }}
            >
              <TsAvatar address={member.address} demo={member.demo} size={size} />
            </TsPressScale>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              pointerEvents="none"
              style={{ height: size, position: 'absolute', width: size }}
            >
              {member.verified ? (
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: TS.surface,
                    borderRadius: 8,
                    bottom: -2,
                    height: 16,
                    justifyContent: 'center',
                    position: 'absolute',
                    right: -2,
                    width: 16,
                  }}
                >
                  <TsSeal />
                </View>
              ) : null}
              {met ? (
                <View
                  style={{
                    backgroundColor: TS.surface,
                    borderColor: TS.fill2,
                    borderRadius: 8,
                    borderWidth: 1,
                    height: 16,
                    justifyContent: 'center',
                    left: -4,
                    paddingHorizontal: 5,
                    position: 'absolute',
                    top: -4,
                  }}
                >
                  <TsText className="font-inter-semibold text-ts-text-2" style={{ fontSize: 9, lineHeight: 14 }}>
                    Met
                  </TsText>
                </View>
              ) : null}
              {waved ? (
                <View style={{ alignItems: 'center', left: size / 2 - 50, position: 'absolute', top: -22, width: 100 }}>
                  <View
                    style={{
                      backgroundColor: TS.primary,
                      borderRadius: 10,
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                    }}
                  >
                    <TsText className="font-inter-semibold text-ts-surface" style={{ fontSize: 11, lineHeight: 16 }}>
                      👋 waved
                    </TsText>
                  </View>
                </View>
              ) : null}
            </View>
          </Animated.View>
        )
      })}
      {more > 0 ? (
        <TsPressScale
          accessibilityHint="Shows the list"
          accessibilityLabel={`${more} more`}
          accessibilityRole="button"
          hitSlop={9}
          onPress={() => {
            tapSelection()
            onMore()
          }}
          style={{
            backgroundColor: TS.primary,
            borderRadius: 13,
            bottom: 2,
            paddingHorizontal: 10,
            paddingVertical: 5,
            position: 'absolute',
            right: 0,
          }}
        >
          <TsText className="font-inter-semibold text-ts-surface" style={{ fontSize: 12, lineHeight: 16 }}>
            {`+${more} more`}
          </TsText>
        </TsPressScale>
      ) : null}
    </>
  )
}
