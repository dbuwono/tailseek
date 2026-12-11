import type { StyleProp, TextStyle } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

export function TsEmptyLine({ style, text }: { style?: StyleProp<TextStyle>; text: string }) {
  return (
    <TsText className="text-ts-text-2" style={[{ paddingHorizontal: TS_GUTTER }, style]}>
      {text}
    </TsText>
  )
}
