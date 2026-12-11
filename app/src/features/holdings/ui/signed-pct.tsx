import { Text } from 'react-native'

import { signedTone } from '@/features/rooms/util/format-stat'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

const COLOR = { down: TS.down, flat: TS.text, up: TS.up } as const

export function SignedPct({ size, text }: { size: number; text: string }) {
  const cut = text.indexOf('.')
  const color = COLOR[signedTone(text)]
  return (
    <TsText
      className="font-display-extrabold"
      style={{ color, fontSize: size, letterSpacing: -0.035 * size, lineHeight: size + 4 }}
    >
      {cut < 0 ? text : text.slice(0, cut)}
      {/* A plain nested Text keeps the size and weight; "8C" is the same colour at 55 %. */}
      {cut < 0 ? null : <Text style={{ color: `${color}8C` }}>{text.slice(cut)}</Text>}
    </TsText>
  )
}
