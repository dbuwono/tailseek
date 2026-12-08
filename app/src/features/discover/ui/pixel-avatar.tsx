import { avatarSvg } from '@tailseek/sdk'
import { View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import { PX } from '@/features/pixel/util/pixel-colors'

/** A deterministic pixel avatar for a seed, with a 2 px ink border. */
export function PixelAvatar({ seed, size }: { seed: string; size: number }) {
  return (
    <View
      style={{
        backgroundColor: PX.raised,
        borderColor: PX.ink,
        borderWidth: 2,
        height: size,
        overflow: 'hidden',
        width: size,
      }}
    >
      <SvgXml height={size - 4} width={size - 4} xml={avatarSvg(seed)} />
    </View>
  )
}
