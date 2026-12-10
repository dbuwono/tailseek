import { useState } from 'react'
import { Image, View } from 'react-native'

import { TS } from '@/features/ui/util/ts-colors'

/** A token's round logo from its remote image; a neutral circle when there is none or it does not load. */
export function TsTokenLogo({ size = 36, uri }: { size?: number; uri?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null)
  const shape = { backgroundColor: TS.fill2, borderRadius: size / 2, height: size, width: size }
  return uri && failed !== uri ? (
    <Image accessibilityIgnoresInvertColors onError={() => setFailed(uri)} source={{ uri }} style={shape} />
  ) : (
    <View style={shape} />
  )
}
