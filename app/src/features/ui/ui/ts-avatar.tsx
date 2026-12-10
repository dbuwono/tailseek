import { useId } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from 'react-native-svg'

import { avatarLook } from '@/features/ui/util/avatar-look'
import { TS } from '@/features/ui/util/ts-colors'

/** How far a CSS "farthest-corner" radial reaches from (x, y) in a unit box, times `pct`. */
const reach = (x: number, y: number, pct: number) => pct * Math.hypot(Math.max(x, 1 - x), Math.max(y, 1 - y))

type TsAvatarProps = {
  address: string
  /** A demo person: the grey marble, whatever the address. */
  demo?: boolean
  /** A 2 dp ring in this colour inside `size`, e.g. the card colour in a stack. */
  ring?: string
  size?: number
}

/**
 * A person as a marble orb: a diagonal blend with a cloud and a highlight, always the same for the same address.
 * Nothing is ever written inside it. It is decoration: the name next to it speaks for screen readers.
 */
export function TsAvatar({ address, demo, ring, size = 40 }: TsAvatarProps) {
  const { from, glow, spot, to, tone } = avatarLook(address, demo)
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
