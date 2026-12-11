import type { ReactNode } from 'react'
import { View, type ViewProps } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

type TsLargeTitleProps = ViewProps & {
  children?: ReactNode
  subtitle?: string | null
  title: string
}

export function TsLargeTitle({ children, style, subtitle, title, ...props }: TsLargeTitleProps) {
  return (
    <View style={[{ paddingBottom: 16, paddingHorizontal: TS_GUTTER, paddingTop: 12 }, style]} {...props}>
      <TsText accessibilityRole="header" variant="title">
        {title}
      </TsText>
      {subtitle ? (
        <TsText className="text-ts-text-2" style={{ lineHeight: 20, marginTop: 4 }}>
          {subtitle}
        </TsText>
      ) : null}
      {children ? <View style={{ marginTop: 16 }}>{children}</View> : null}
    </View>
  )
}
