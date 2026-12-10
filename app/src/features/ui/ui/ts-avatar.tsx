import { useId } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg'

import { type AvatarFace, avatarLook } from '@/features/ui/util/avatar-look'
import { TS } from '@/features/ui/util/ts-colors'

/** How far a CSS "farthest-corner" radial reaches from (x, y) in a unit box, times `pct`. */
const reach = (x: number, y: number, pct: number) => pct * Math.hypot(Math.max(x, 1 - x), Math.max(y, 1 - y))

const INK = TS.text
const STROKE = { fill: 'none', stroke: INK, strokeLinecap: 'round', strokeWidth: 3.4 } as const

/** The eyes and mouth, in a 100-unit box. Eye shines only from 28 dp, where they still read. */
function Face({ face, shine }: { face: AvatarFace; shine: boolean }) {
  const [dx, dy] = face.look
  const eyes = [41.5 + dx, 58.5 + dx].map((x) => [x, 46 + dy] as const)
  const r = 5.5
  return (
    <>
      {face.cheeks ? (
        <>
          <Circle cx={28} cy={58} fill="#FFFFFF" opacity={0.45} r={6} />
          <Circle cx={72} cy={58} fill="#FFFFFF" opacity={0.45} r={6} />
        </>
      ) : null}
      {eyes.map(([x, y], i) => {
        if (face.eyes === 'happy')
          return <Path d={`M${x - r} ${y + 1} Q${x} ${y - r - 1} ${x + r} ${y + 1}`} key={i} {...STROKE} />
        if (face.eyes === 'wink' && i === 0) return <Path d={`M${x - r} ${y} L${x + r} ${y}`} key={i} {...STROKE} />
        return (
          <G key={i}>
            <Circle cx={x} cy={y} fill={INK} r={r} />
            {shine ? <Circle cx={x + 1.6} cy={y - 1.8} fill="#FFFFFF" r={1.6} /> : null}
          </G>
        )
      })}
      {face.mouth === 'smile' ? <Path d="M42 62 Q50 71 58 62" {...STROKE} /> : null}
      {face.mouth === 'o' ? <Ellipse cx={50} cy={64} fill={INK} rx={4} ry={4.6} /> : null}
      {face.mouth === 'flat' ? <Path d="M44 64 L56 64" {...STROKE} /> : null}
      {face.mouth === 'grin' ? <Path d="M41 61 Q50 73 59 61 Z" fill={INK} /> : null}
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
 * A person as a marble orb with a little face: a diagonal blend with a cloud and a highlight, and eyes, a look and a
 * mouth, always the same for the same address. No letters are ever written inside it. It is decoration: the name next
 * to it speaks for screen readers.
 */
export function TsAvatar({ address, demo, ring, size = 40 }: TsAvatarProps) {
  const { face, from, glow, spot, to, tone } = avatarLook(address, demo)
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
        </Defs>
        <Circle {...orb} fill={`url(#${id}base)`} />
        <Circle {...orb} fill={`url(#${id}tone)`} />
        <Circle {...orb} fill={`url(#${id}glow)`} />
        <G scale={d / 100}>
          <Face face={face} shine={d >= 28} />
        </G>
      </Svg>
    </View>
  )
}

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
