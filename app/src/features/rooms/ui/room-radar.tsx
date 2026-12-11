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
import { radarPick, type RadarRing, spreadAngles } from '@/features/rooms/util/people-radar'
import {
  badgeRow,
  holdsToken,
  morePillWidth,
  radarCoins,
  type RadarToken,
  ringGap,
} from '@/features/rooms/util/radar-tokens'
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

const SIZE = 340
const C = SIZE / 2
/** Each ring: its radius, the size of what sits on it, its coin badge, and the clear space kept between two neighbours. */
const RINGS = {
  best: { between: 8, coin: 18, label: 'Best match', r: 62, size: 44 },
  room: { between: 4, coin: 13, label: 'In the room', r: 160, size: 10 },
  some: { between: 8, coin: 16, label: 'Some in common', r: 116, size: 38 },
} as const
/** A face on the outer ring of a small room. */
const ROOM_FACE = 30
/** How far the badge row's centre sits inside a face's outer rim, so it docks on the orb. */
const DOCK = 2
/** The seal and the Met pill sit this far out past the top-left corner of a face's box. */
const CORNER = 4
/** The seal's size and the Met pill's height and width. */
const SEAL = 16
const MET_W = 28

/** How far from a face's centre the seal and the Met pill past its top-left corner reach. */
function cornerReach(size: number, verified: boolean, met: boolean) {
  const c = size / 2
  const seal = verified ? Math.SQRT2 * (c + CORNER - SEAL / 2) + SEAL / 2 : 0
  const start = -CORNER + (verified ? SEAL + 2 : 0)
  const pill = met
    ? Math.max(...[start, start + MET_W].flatMap((x) => [-CORNER, SEAL - CORNER].map((y) => Math.hypot(x - c, y - c))))
    : 0
  return Math.max(seal, pill)
}
const ME = 52
const STAGGER_MS = 40
/** A filtered-out person fades to this. */
const DIM = 0.3

const SWEEP_MS = 6000
const SWEEP_DEG = 70
const SWEEP_STEPS = 14
/** How long the ring of a ping grows and fades once the sweep passes a face. */
const PING_MS = 700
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

/** Best matches that already got their ping buzz, for as long as the app runs. */
const buzzed = new Set<string>()

/** The slow jade sweep; its leading edge is at `turn` degrees. It is only mounted when Reduce Motion is off. */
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

/**
 * The faint jade ring a face gives as the sweep passes it. The time since the pass comes from the face's angle and the
 * sweep itself, on the UI thread; `onPass` runs on the JS side only at the pass.
 */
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

/** Fades to `DIM` and back with the kit's spring; at once with Reduce Motion. */
function useDim(dim: boolean) {
  const reduce = useReducedMotion()
  const fade = useSharedValue(dim ? DIM : 1)
  useEffect(() => {
    fade.set(reduce ? (dim ? DIM : 1) : withSpring(dim ? DIM : 1, TS_SPRING))
  }, [dim, fade, reduce])
  return useAnimatedStyle(() => ({ opacity: fade.get() }))
}

type Placed = {
  /** Where the face sits around you, in degrees clockwise from 3 o'clock, as the sweep turns. */
  angle: number
  coin: number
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
  /** The token filter: its holders glow in its tint, everyone else fades. */
  focus: RadarToken | null
  /** Token logos by mint; a coin without one shows its ticker's letter. */
  logos: ReadonlyMap<string, string | null>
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
 * of the address and never a direction. A face wears coins: the tokens you both hold, or on the outer ring the one its
 * card shows first. A tap on an orb opens the card. The orbs spring in one after another when the radar first shows
 * and a new person pops in, and the sweep pings each face it passes. With Reduce Motion nothing sweeps, pings or
 * springs. Until your own tokens have loaded it is the rings and you, so the first people shown are already on their rings.
 */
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

/** A dot of the crowd on the outer ring: no coin, only the fade of the filter. */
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
  /** The filter token's tint when this person holds it. */
  glow: string | null
  dim: boolean
  logos: ReadonlyMap<string, string | null>
  mine: readonly PickerHolding[]
  onSelect: (address: string) => void
  order: number
  placed: Placed
  turn?: SharedValue<number>
}

/** One face: the orb, its coins, the seal, Met and the wave tag, the glow or fade of the filter, and the sweep's ping. */
function RadarFace({ dim, glow, logos, mine, onSelect, order, placed, turn }: FaceProps) {
  const { angle, coin, coins, member, met, more, ring, size, waved, x, y } = placed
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
  // The badges sit on the rim facing away from you, along the ring, so they never reach the centre or a neighbour.
  const row = badgeRow(coins.length, coin, more)
  const out = (angle * Math.PI) / 180
  const [ux, uy] = [Math.cos(out), Math.sin(out)]
  // The row reads left to right, or top to bottom on the sides.
  const flip = uy > 0 || (uy === 0 && ux < 0) ? -1 : 1
  const [tx, ty] = [-uy * flip, ux * flip]
  const dock = size / 2 - DOCK
  const badgeAt = (at: number, width: number, height: number) => ({
    height,
    left: size / 2 + dock * ux + at * tx - width / 2,
    position: 'absolute' as const,
    top: size / 2 + dock * uy + at * ty - height / 2,
    width,
  })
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
              {row.coins.map((at, i) => (
                <View key={coins[i]!.mint} style={badgeAt(at, coin, coin)}>
                  <TsTokenCoin size={coin} symbol={coins[i]!.symbol} uri={logos.get(coins[i]!.mint)} />
                </View>
              ))}
            </Animated.View>
          ) : null}
          {row.pill !== null ? (
            <Animated.View
              entering={spring(order * STAGGER_MS + 160)}
              style={{
                ...badgeAt(row.pill, morePillWidth(more), 14),
                alignItems: 'center',
                backgroundColor: TS.surface,
                borderColor: TS.fill2,
                borderRadius: 7,
                borderWidth: 1,
                justifyContent: 'center',
              }}
            >
              <TsText className="font-inter-semibold text-ts-text-2" style={{ fontSize: 9, lineHeight: 12 }}>
                {`+${more}`}
              </TsText>
            </Animated.View>
          ) : null}
          {member.verified || met ? (
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                gap: 2,
                left: -CORNER,
                position: 'absolute',
                top: -CORNER,
              }}
            >
              {member.verified ? (
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: TS.surface,
                    borderRadius: SEAL / 2,
                    height: SEAL,
                    justifyContent: 'center',
                    width: SEAL,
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
                    alignItems: 'center',
                    borderRadius: SEAL / 2,
                    borderWidth: 1,
                    height: SEAL,
                    justifyContent: 'center',
                    width: MET_W,
                  }}
                >
                  <TsText className="font-inter-semibold text-ts-text-2" style={{ fontSize: 9, lineHeight: 14 }}>
                    Met
                  </TsText>
                </View>
              ) : null}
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
    </Animated.View>
  )
}

/** The people of the radar: the dots, the faces with their coins and badges, and the "+N more" chip. */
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
    // One pass over the waves and one over your tokens, so a member costs only its own tokens.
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
    const place = (ring: RadarRing, people: typeof pick.best, size: number = RINGS[ring].size): Placed[] => {
      const { between, coin, r } = RINGS[ring]
      const dots = ring === 'room' && size === RINGS.room.size
      const badges = people.map((p) => radarCoins(own, p.member.holdings, ring))
      // The widest face sets the spacing: its badge row seen from the ring, or the seal and Met past its corner.
      const half = dots
        ? size / 2
        : Math.max(
            size / 2,
            ...badges.map(({ coins, more }) => ((badgeRow(coins.length, coin, more).span / 2) * r) / (r + size / 2)),
            ...people.map((p) => cornerReach(size, p.member.verified, met.has(p.address))),
          )
      const angles = spreadAngles(
        people.map((p) => p.address),
        ringGap(half, between, r),
      )
      return people.map((p, i) => {
        // A dot sits a little in or out of its ring, so the outer ring reads as a crowd and not as a chain.
        const at = dots ? r + ((tsHash(p.address) >>> 9) % 13) - 6 : r
        const x = C + at * Math.cos(angles[i]!)
        const y = C + at * Math.sin(angles[i]!)
        return {
          angle: ((Math.atan2(y - C, x - C) * 180) / Math.PI + 360) % 360,
          coin: RINGS[ring].coin,
          member: p.member,
          met: met.has(p.address),
          ring,
          size,
          waved: p.waved,
          x,
          y,
          ...badges[i]!,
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
