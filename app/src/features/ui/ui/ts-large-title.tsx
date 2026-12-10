import type { ReactNode } from 'react'
import { View, type ViewProps } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

type TsLargeTitleProps = ViewProps & {
  /** Shown under the subtitle, 16 dp down: a chip row, a search field. */
  children?: ReactNode
  subtitle?: string | null
  title: string
}

/**
 * The big title of a screen with a grey line under it ("Feed" / "Your network · 12 people"). It stands at the top of a
 * tab's root screen, or under a `TsHeader` that holds only the back button.
 */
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
