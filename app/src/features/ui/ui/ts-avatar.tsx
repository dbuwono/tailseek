import { memo, useId, useMemo } from 'react'
import { View } from 'react-native'
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg'

import { AVATAR_PART_FILLS, type AvatarFace, avatarLook } from '@/features/ui/util/avatar-look'
import { TS } from '@/features/ui/util/ts-colors'

/** How far a CSS "farthest-corner" radial reaches from (x, y) in a unit box, times `pct`. */
const reach = (x: number, y: number, pct: number) => pct * Math.hypot(Math.max(x, 1 - x), Math.max(y, 1 - y))

const INK = TS.text
const STROKE = { fill: 'none', stroke: INK, strokeLinecap: 'round', strokeWidth: 3.4 } as const

const WHITE = TS.surface

/** Both eyes at `y`, the left at `l` and the right at `rr`. `fine` adds the details that only read from 28 dp. */
function Eyes({ fine, kind, l, rr, y }: { fine: boolean; kind: AvatarFace['eyes']; l: number; rr: number; y: number }) {
  const r = 5.5
  if (kind === 'shades')
    return (
      <>
        <Path d={`M${l - 8} ${y - 4} L22 ${y - 6} M${rr + 8} ${y - 4} L78 ${y - 6}`} {...STROKE} />
        <Rect fill={INK} height={5} rx={2.5} width={rr - l + 16} x={l - 8} y={y - 6} />
        {[l, rr].map((x, i) => (
          <G key={i}>
            <Rect fill={INK} height={13} rx={5.5} width={16} x={x - 8} y={y - 6} />
            {fine ? (
              <Path
                d={`M${x - 3.5} ${y + 2.5} L${x + 1.5} ${y - 2.5}`}
                opacity={0.85}
                stroke={WHITE}
                strokeLinecap="round"
                strokeWidth={2}
              />
            ) : null}
          </G>
        ))}
      </>
    )
  return [l, rr].map((x, i) => {
    if (kind === 'happy')
      return <Path d={`M${x - r} ${y + 1} Q${x} ${y - r - 1} ${x + r} ${y + 1}`} key={i} {...STROKE} />
    if (kind === 'wink' && i === 0) return <Path d={`M${x - r} ${y} L${x + r} ${y}`} key={i} {...STROKE} />
    if (kind === 'laser')
      return (
        <G key={i}>
          {fine ? <Circle cx={x} cy={y} fill={AVATAR_PART_FILLS.laser} opacity={0.32} r={10} /> : null}
          <Circle cx={x} cy={y} fill={INK} r={r} />
          <Circle cx={x} cy={y} fill={AVATAR_PART_FILLS.laser} r={3.7} />
          {fine ? <Circle cx={x} cy={y} fill={WHITE} r={1.5} /> : null}
        </G>
      )
    if (kind === 'diamond')
      return (
        <G key={i}>
          <Path
            d={`M${x - 7} ${y - 2} L${x - 3.5} ${y - 6.5} L${x + 3.5} ${y - 6.5} L${x + 7} ${y - 2} L${x} ${y + 7.5} Z`}
            fill={AVATAR_PART_FILLS.diamond}
            stroke={INK}
            strokeLinejoin="round"
            strokeWidth={2.6}
          />
          {fine ? <Path d={`M${x - 6} ${y - 2} L${x + 6} ${y - 2}`} stroke={INK} strokeWidth={1.6} /> : null}
        </G>
      )
    if (kind === 'hypno')
      return (
        <G key={i}>
          <Circle cx={x} cy={y} fill={WHITE} r={6.4} stroke={INK} strokeWidth={2.8} />
          <Circle cx={x} cy={y} fill={INK} r={2.5} />
        </G>
      )
    if (kind === 'rekt')
      return (
        <Path
          d={`M${x - 4.5} ${y - 4.5} L${x + 4.5} ${y + 4.5} M${x + 4.5} ${y - 4.5} L${x - 4.5} ${y + 4.5}`}
          key={i}
          {...STROKE}
        />
      )
    return (
      <G key={i}>
        <Circle cx={x} cy={y} fill={INK} r={r} />
        {fine ? <Circle cx={x + 1.6} cy={y - 1.8} fill={WHITE} r={1.6} /> : null}
      </G>
    )
  })
}

/** The cheeks, eyes and mouth, in a 100-unit box. */
function Face({ face, fine }: { face: AvatarFace; fine: boolean }) {
  const [dx, dy] = face.look
  const grin = face.mouth === 'grin' || face.mouth === 'tongue'
  return (
    <>
      {face.cheeks ? (
        <>
          <Circle cx={28} cy={58} fill={WHITE} opacity={0.45} r={6} />
          <Circle cx={72} cy={58} fill={WHITE} opacity={0.45} r={6} />
        </>
      ) : null}
      <Eyes fine={fine} kind={face.eyes} l={41.5 + dx} rr={58.5 + dx} y={46 + dy} />
      {face.mouth === 'smile' ? <Path d="M42 62 Q50 71 58 62" {...STROKE} /> : null}
      {face.mouth === 'o' ? <Ellipse cx={50} cy={64} fill={INK} rx={4} ry={4.6} /> : null}
      {face.mouth === 'flat' ? <Path d="M44 64 L56 64" {...STROKE} /> : null}
      {grin ? <Path d="M41 61 Q50 73 59 61 Z" fill={INK} /> : null}
      {face.mouth === 'tongue' ? (
        <Path
          d="M48.5 65 V70 A4.5 4.5 0 0 0 57.5 70 V65 Z"
          fill={AVATAR_PART_FILLS.tongue}
          stroke={INK}
          strokeLinejoin="round"
          strokeWidth={2}
        />
      ) : null}
      {face.mouth === 'smirk' ? <Path d="M43 65 Q53 67 59 59.5" {...STROKE} /> : null}
      {face.mouth === 'gm' ? (
        <>
          <Path
            d="M40 60 H60 Q60 72 50 72 Q40 72 40 60 Z"
            fill={WHITE}
            stroke={INK}
            strokeLinejoin="round"
            strokeWidth={3}
          />
          {fine ? <Path d="M41 65.5 H59" stroke={INK} strokeWidth={1.6} /> : null}
        </>
      ) : null}
    </>
  )
}

/** The hat, in a 100-unit box: a backwards cap with its strap gap in `to`, or a party hat with a `from` stripe. */
function Hat({ from, kind, to }: { from: string; kind: NonNullable<AvatarFace['accessory']>; to: string }) {
  if (kind === 'cap')
    return (
      <>
        <Rect fill={INK} height={27} width={100} x={0} y={0} />
        <Rect fill={INK} height={10} rx={5} width={30} x={76} y={22} />
        <Path d="M41 27.5 A9 7 0 0 1 59 27.5 Z" fill={to} />
      </>
    )
  return (
    <>
      <Path d="M58 7 L44 25 L69 23 Z" fill={WHITE} stroke={INK} strokeLinejoin="round" strokeWidth={2.6} />
      <Path d="M51.5 16 L63.5 15.5" stroke={from} strokeLinecap="round" strokeWidth={3.2} />
      <Circle cx={58} cy={7} fill={INK} r={3.6} />
    </>
  )
}

type TsAvatarProps = {
  address: string
  /** A demo person: the grey marble, whatever the address. */
  demo?: boolean
  /** A 2 dp ring in this colour inside `size`, e.g. the card colour in a stack. */
  ring?: string
  size?: number
}

/**
 * A person as a marble orb with a little face: a diagonal blend with a cloud and a highlight, and eyes, a look, a
 * mouth and sometimes a hat, always the same for the same address. No letters are ever written inside it. It is decoration: the name next
 * to it speaks for screen readers.
 */
export const TsAvatar = memo(function TsAvatar({ address, demo, ring, size = 40 }: TsAvatarProps) {
  const { face, from, glow, spot, to, tone } = useMemo(() => avatarLook(address, demo), [address, demo])
  // One set of gradient ids per avatar, so no orb can pick up the gradient of another. useId gives ":r1:"; SVG ids take no colon.
  const id = useId().replace(/:/g, '')
  const d = ring ? size - 4 : size
  const orb = { cx: d / 2, cy: d / 2, r: d / 2 }
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ borderColor: ring, borderRadius: size / 2, borderWidth: ring ? 2 : 0, height: size, width: size }}
    >
      <Svg height={d} width={d}>
        <Defs>
          <LinearGradient id={`${id}base`} x1="0" x2="1" y1="0" y2="1">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
          <RadialGradient
            cx={tone[0] * d}
            cy={tone[1] * d}
            gradientUnits="userSpaceOnUse"
            id={`${id}tone`}
            r={reach(tone[0], tone[1], 0.55) * d}
          >
            <Stop offset="0" stopColor={to} stopOpacity="1" />
            <Stop offset="1" stopColor={to} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient
            cx={spot[0] * d}
            cy={spot[1] * d}
            gradientUnits="userSpaceOnUse"
            id={`${id}glow`}
            r={reach(spot[0], spot[1], 0.45) * d}
          >
            <Stop offset="0" stopColor={glow} stopOpacity="1" />
            <Stop offset="1" stopColor={glow} stopOpacity="0" />
          </RadialGradient>
          {face.accessory ? (
            <ClipPath id={`${id}orb`}>
              <Circle {...orb} />
            </ClipPath>
          ) : null}
        </Defs>
        <Circle {...orb} fill={`url(#${id}base)`} />
        <Circle {...orb} fill={`url(#${id}tone)`} />
        <Circle {...orb} fill={`url(#${id}glow)`} />
        {face.accessory ? (
          // The cap runs past the orb, so the orb clips it. The clip sits outside the scale, in the units of the orb.
          <G clipPath={`url(#${id}orb)`}>
            <G scale={d / 100}>
              <Hat from={from} kind={face.accessory} to={to} />
            </G>
          </G>
        ) : null}
        <G scale={d / 100}>
          {/* The glint, the glow and the other fine lines only from 28 dp, where they still read. */}
          <Face face={face} fine={d >= 28} />
        </G>
      </Svg>
    </View>
  )
})

/** Up to `max` small avatars that overlap by a third, each with a ring in the colour of the ground they sit on. */
export function TsAvatarStack({
  addresses,
  max = 3,
  ring = TS.surface,
  size = 24,
}: {
  addresses: readonly string[]
  max?: number
  ring?: string
  size?: number
}) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {addresses.slice(0, max).map((address, i) => (
        <View key={address} style={{ marginLeft: i === 0 ? 0 : -size / 3 }}>
          <TsAvatar address={address} ring={ring} size={size} />
        </View>
      ))}
    </View>
  )
}
