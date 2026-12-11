import type { PickerHolding, VisibleMember } from '@tailseek/sdk'
import { useEffect, useMemo, useState } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  LinearTransition,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated'
import Svg, { Circle, Path } from 'react-native-svg'
import { scheduleOnRN } from 'react-native-worklets'

import type { RoomWaves } from '@/features/rooms/data-access/use-room-waves'
import { memberLine } from '@/features/rooms/util/member-line'
import { memberName } from '@/features/rooms/util/member-name'
import {
  type Badge,
  type Disc,
  faceBadges,
  faceCircles,
  labelCircles,
  placeRing,
  radarPick,
  type RadarRing,
} from '@/features/rooms/util/people-radar'
import { holdsToken, radarCoins, type RadarToken } from '@/features/rooms/util/radar-tokens'
import { ownTokens, sharedWith } from '@/features/rooms/util/shared-tokens'
import { metAddresses } from '@/features/rooms/util/waves'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TS_SPRING, TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenCoin } from '@/features/ui/ui/ts-token-logo'
import { avatarLook } from '@/features/ui/util/avatar-look'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { tsHash } from '@/features/ui/util/ts-hash'
import { TS } from '@/features/ui/util/ts-colors'
import { tokenTint } from '@/features/ui/util/token-look'

const SIZE = 372
const C = SIZE / 2
const RINGS = {
  best: { between: 8, coin: 18, label: 'Best match', labelWidth: 66, r: 72, size: 44 },
  room: { between: 4, coin: 13, label: 'In the room', labelWidth: 72, r: 176, size: 10 },
  some: { between: 8, coin: 16, label: 'Some in common', labelWidth: 92, r: 128, size: 38 },
} as const
const ROOM_FACE = 30
const ME = 52
const STAGGER_MS = 40
const DIM = 0.3

const SWEEP_MS = 6000
const SWEEP_DEG = 70
const SWEEP_STEPS = 14
const PING_MS = 700
const point = (deg: number) => `${C + C * Math.cos((deg * Math.PI) / 180)} ${C + C * Math.sin((deg * Math.PI) / 180)}`
/** The jade wedge as thin slices that fade from the leading edge back; SVG has no conic blend. */
const SWEEP = Array.from({ length: SWEEP_STEPS }, (_, i) => {
  const step = SWEEP_DEG / SWEEP_STEPS
  // Overlap the wedges to avoid seams in the sweep.
  return {
    d: `M${C} ${C} L${point(-(i + 1) * step)} A${C} ${C} 0 0 1 ${point(-i * step + 0.5)} Z`,
    opacity: 0.16 * (1 - i / SWEEP_STEPS),
  }
})

const buzzed = new Set<string>()

function Sweep({ turn }: { turn: SharedValue<number> }) {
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

/** Dispatch to JS only on a sweep pass so frame updates stay on the UI thread. */
function Ping({
  angle,
  onPass,
  size,
  turn,
}: {
  angle: number
  onPass?: () => void
  size: number
  turn: SharedValue<number>
}) {
  const ring = size + 10
  const grow = (size + 38) / ring
  const style = useAnimatedStyle(() => {
    const p = ((((turn.get() - angle + 360) % 360) / 360) * SWEEP_MS) / PING_MS
    if (p >= 1) return { opacity: 0, transform: [{ scale: 1 }] }
    return { opacity: 0.55 * (1 - p), transform: [{ scale: 1 + (grow - 1) * (1 - (1 - p) * (1 - p)) }] }
  })
  // At angle 0 the sweep starts past the face; 1° keeps one pass per turn.
  const at = Math.max(angle, 1)
  useAnimatedReaction(
    () => turn.get() >= at,
    (passed, before) => {
      if (onPass && passed && before === false) scheduleOnRN(onPass)
    },
  )
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          borderColor: TS.accent,
          borderRadius: ring / 2,
          borderWidth: 2,
          height: ring,
          left: (size - ring) / 2,
          position: 'absolute',
          top: (size - ring) / 2,
          width: ring,
        },
        style,
      ]}
    />
  )
}

function useDim(dim: boolean) {
  const reduce = useReducedMotion()
  const fade = useSharedValue(dim ? DIM : 1)
  useEffect(() => {
    fade.set(reduce ? (dim ? DIM : 1) : withSpring(dim ? DIM : 1, TS_SPRING))
  }, [dim, fade, reduce])
  return useAnimatedStyle(() => ({ opacity: fade.get() }))
}

type Placed = {
  angle: number
  badges: Badge[]
  coins: RadarToken[]
  member: VisibleMember
  met: boolean
  more: number
  ring: RadarRing
  size: number
  waved: boolean
  x: number
  y: number
}

type Props = {
  focus: RadarToken | null
  logos: ReadonlyMap<string, string | null>
  me?: string
  members: VisibleMember[]
  mine?: readonly PickerHolding[]
  onMore: () => void
  onSelect: (address: string) => void
  waves: RoomWaves
}

/** Hash radar angles so the display never exposes a member's actual direction. */
export function RoomRadar({ me, mine, ...people }: Props) {
  const reduce = useReducedMotion()
  const turn = useSharedValue(0)
  useEffect(() => {
    if (reduce) return
    turn.set(withRepeat(withTiming(360, { duration: SWEEP_MS, easing: Easing.linear }), -1))
    return () => cancelAnimation(turn)
  }, [reduce, turn])
  return (
    <View style={{ alignSelf: 'center', height: SIZE, marginBottom: 8, width: SIZE }}>
      {reduce ? null : <Sweep turn={turn} />}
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
      {mine ? <RadarPeople mine={mine} turn={reduce ? undefined : turn} {...people} /> : null}
    </View>
  )
}

function RadarDot({
  dim,
  member,
  order,
  x,
  y,
}: {
  dim: boolean
  member: VisibleMember
  order: number
  x: number
  y: number
}) {
  const reduce = useReducedMotion()
  const faded = useDim(dim)
  return (
    <Animated.View
      accessibilityElementsHidden
      entering={
        reduce
          ? undefined
          : ZoomIn.springify()
              .damping(14)
              .stiffness(220)
              .delay(order * STAGGER_MS)
      }
      importantForAccessibility="no-hide-descendants"
      layout={
        reduce ? undefined : LinearTransition.springify().damping(TS_SPRING.damping).stiffness(TS_SPRING.stiffness)
      }
      pointerEvents="none"
      style={{ height: 10, left: x - 5, position: 'absolute', top: y - 5, width: 10 }}
    >
      <Animated.View
        style={[
          {
            backgroundColor: avatarLook(member.address, member.demo).from,
            borderColor: TS.surface,
            borderRadius: 5,
            borderWidth: 2,
            height: 10,
            width: 10,
          },
          faded,
        ]}
      />
    </Animated.View>
  )
}

type FaceProps = {
  glow: string | null
  dim: boolean
  logos: ReadonlyMap<string, string | null>
  mine: readonly PickerHolding[]
  onSelect: (address: string) => void
  order: number
  placed: Placed
  turn?: SharedValue<number>
}

function RadarFace({ dim, glow, logos, mine, onSelect, order, placed, turn }: FaceProps) {
  const { angle, badges, coins, member, met, more, ring, size, waved, x, y } = placed
  const reduce = useReducedMotion()
  const faded = useDim(dim)
  // The last tint stays while the glow fades out.
  const [tint, setTint] = useState(glow)
  if (glow && glow !== tint) setTint(glow)
  const lit = useSharedValue(glow ? 1 : 0)
  useEffect(() => {
    lit.set(reduce ? (glow ? 1 : 0) : withSpring(glow ? 1 : 0, TS_SPRING))
  }, [glow, lit, reduce])
  const halo = useAnimatedStyle(() => ({ opacity: lit.get() }))
  const spring = (delay: number) => (reduce ? undefined : ZoomIn.springify().damping(14).stiffness(220).delay(delay))
  const box = (b: Badge) => ({
    height: b.h,
    left: size / 2 + b.x - b.w / 2,
    position: 'absolute' as const,
    top: size / 2 + b.y - b.h / 2,
    width: b.w,
  })
  const pill = { borderColor: TS.fill2, borderWidth: 1 }
  const says = [
    memberName(member),
    memberLine(member, mine),
    member.verified ? 'verified' : null,
    met ? 'met' : null,
    waved ? 'waved at you' : null,
  ]
  const buzz =
    ring === 'best' && !buzzed.has(member.address)
      ? () => {
          if (buzzed.has(member.address)) return
          buzzed.add(member.address)
          tapLight()
        }
      : undefined
  return (
    <Animated.View
      entering={spring(order * STAGGER_MS)}
      layout={
        reduce ? undefined : LinearTransition.springify().damping(TS_SPRING.damping).stiffness(TS_SPRING.stiffness)
      }
      style={{ height: size, left: x - size / 2, position: 'absolute', top: y - size / 2, width: size }}
    >
      <Animated.View style={[{ height: size, width: size }, faded]}>
        {turn ? <Ping angle={angle} onPass={buzz} size={size} turn={turn} /> : null}
        {tint ? (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                backgroundColor: tint,
                borderRadius: size / 2,
                boxShadow: `0 0 0 3px ${tint}80, 0 0 16px 6px ${tint}66`,
                height: size,
                position: 'absolute',
                width: size,
              },
              halo,
            ]}
          />
        ) : null}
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
          {/* Android clips a filtered view to its box, so only the orb goes grey, never the badges past its edge. */}
          <View style={{ filter: dim ? 'grayscale(1)' : undefined }}>
            <TsAvatar address={member.address} demo={member.demo} size={size} />
          </View>
        </TsPressScale>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={{ height: size, position: 'absolute', width: size }}
        >
          {coins.length > 0 ? (
            <Animated.View
              entering={spring(order * STAGGER_MS + 120)}
              style={{ height: size, position: 'absolute', width: size }}
            >
              {badges
                .filter((b) => b.kind === 'coin')
                .map((b, i) => (
                  <View key={coins[i]!.mint} style={box(b)}>
                    <TsTokenCoin size={b.w} symbol={coins[i]!.symbol} uri={logos.get(coins[i]!.mint)} />
                  </View>
                ))}
              {badges
                .filter((b) => b.kind === 'more')
                .map((b) => (
                  <View
                    key="more"
                    style={{
                      ...box(b),
                      ...pill,
                      alignItems: 'center',
                      backgroundColor: TS.surface,
                      borderRadius: b.h / 2,
                      justifyContent: 'center',
                    }}
                  >
                    <TsText className="font-inter-semibold text-ts-text-2" style={{ fontSize: 9, lineHeight: 12 }}>
                      {`+${more}`}
                    </TsText>
                  </View>
                ))}
            </Animated.View>
          ) : null}
          {badges
            .filter((b) => b.kind === 'seal' || b.kind === 'met')
            .map((b) => (
              <View
                key={b.kind}
                style={{
                  ...box(b),
                  ...(b.kind === 'met' ? pill : null),
                  alignItems: 'center',
                  backgroundColor: TS.surface,
                  borderRadius: b.h / 2,
                  justifyContent: 'center',
                }}
              >
                {b.kind === 'seal' ? (
                  <TsSeal />
                ) : (
                  <TsText className="font-inter-semibold text-ts-text-2" style={{ fontSize: 9, lineHeight: 14 }}>
                    Met
                  </TsText>
                )}
              </View>
            ))}
          {badges
            .filter((b) => b.kind === 'waved')
            .map((b) => (
              <View key="waved" style={{ ...box(b), alignItems: 'center' }}>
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
            ))}
        </View>
      </Animated.View>
    </Animated.View>
  )
}

function RadarPeople({
  focus,
  logos,
  members,
  mine,
  onMore,
  onSelect,
  turn,
  waves,
}: Omit<Props, 'me' | 'mine'> & { mine: readonly PickerHolding[]; turn?: SharedValue<number> }) {
  const { incoming, me: self, waves: all } = waves
  const { dots, faces, more } = useMemo(() => {
    // Index waves and owned tokens once so matching scales with each member's own holdings.
    const met = metAddresses(all, self)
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
    const placed: Disc[] = [
      { r: ME / 2, x: 0, y: 0 },
      ...Object.values(RINGS).flatMap((ring) => labelCircles(ring.r, ring.labelWidth)),
    ]
    const place = (ring: RadarRing, people: typeof pick.best, size: number = RINGS[ring].size): Placed[] => {
      const { between, coin, labelWidth, r } = RINGS[ring]
      const dots = ring === 'room' && size === RINGS.room.size
      const looks = people.map((p) => {
        const badges = dots ? { coins: [], more: 0 } : radarCoins(own, p.member.holdings, ring)
        const look = {
          coin,
          coins: badges.coins.length,
          met: !dots && met.has(p.address),
          more: badges.more,
          size,
          verified: !dots && p.member.verified,
          waved: !dots && p.waved,
        }
        return { badges, look }
      })
      const spots = placeRing(
        people.map((p, i) => ({ address: p.address, look: looks[i]!.look })),
        { between, label: labelWidth, r },
        placed,
      )
      spots.forEach((spot, i) => placed.push(...faceCircles(looks[i]!.look, spot)))
      return people.map((p, i) => {
        const { angle } = spots[i]!
        // Vary dot radius so a crowded ring does not look like a single chain.
        const at = dots ? r + ((tsHash(p.address) >>> 9) % 13) - 6 : r
        return {
          angle: (angle * 180) / Math.PI,
          badges: faceBadges(looks[i]!.look, angle),
          coins: looks[i]!.badges.coins,
          member: p.member,
          met: met.has(p.address),
          more: looks[i]!.badges.more,
          ring,
          size,
          waved: p.waved,
          x: C + at * Math.cos(angle),
          y: C + at * Math.sin(angle),
        }
      })
    }
    return {
      dots: place('room', pick.dots),
      faces: [...place('best', pick.best), ...place('some', pick.some), ...place('room', pick.room, ROOM_FACE)],
      more: pick.more,
    }
  }, [all, incoming, members, mine, self])
  const [first] = useState(() => new Map([...faces, ...dots].map((p, i) => [p.member.address, i])))
  const tint = focus ? tokenTint(focus.symbol) : null
  const holds = (m: VisibleMember) => !focus || holdsToken(m.holdings, focus.mint)

  return (
    <>
      {dots.map(({ member, x, y }) => (
        <RadarDot
          dim={!holds(member)}
          key={member.address}
          member={member}
          order={first.get(member.address) ?? 0}
          x={x}
          y={y}
        />
      ))}
      {faces.map((placed) => (
        <RadarFace
          dim={!holds(placed.member)}
          glow={focus && holds(placed.member) ? tint : null}
          key={placed.member.address}
          logos={logos}
          mine={mine}
          onSelect={onSelect}
          order={first.get(placed.member.address) ?? 0}
          placed={placed}
          turn={turn}
        />
      ))}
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
