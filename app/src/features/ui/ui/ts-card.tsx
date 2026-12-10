import { View, type ViewProps } from 'react-native'

import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

/**
 * The embedded object inside a post or a row (a token, a room, a badge): white, a hairline, a soft shadow, radius 16.
 * Its children sit in a row. Lists are rows with hairlines; this is the only card of the look.
 */
export function TsCard({ style, ...props }: ViewProps) {
  return (
    <View
      style={[
        {
          alignItems: 'center',
          backgroundColor: TS.surface,
          borderColor: TS.line,
          borderRadius: 16,
          borderWidth: 1,
          boxShadow: TS_CARD_SHADOW,
          flexDirection: 'row',
          gap: 12,
          padding: 11,
        },
        style,
      ]}
      {...props}
    />
  )
}
