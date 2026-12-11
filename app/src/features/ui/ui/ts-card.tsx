import { View, type ViewProps } from 'react-native'

import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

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
