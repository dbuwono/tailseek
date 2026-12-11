import type { StyleProp, TextStyle } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

/** The grey line a section or a tab shows in place of its rows, at the page gutter. A whole empty screen is a `TsState`. */
export function TsEmptyLine({ style, text }: { style?: StyleProp<TextStyle>; text: string }) {
  return (
    <TsText className="text-ts-text-2" style={[{ paddingHorizontal: TS_GUTTER }, style]}>
      {text}
    </TsText>
  )
}
