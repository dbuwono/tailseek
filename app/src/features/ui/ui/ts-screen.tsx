import { View, type ViewProps } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useDarkStatusBar } from '@/features/ui/data-access/use-dark-status-bar'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TS } from '@/features/ui/util/ts-colors'

type TsScreenProps = ViewProps & {
  /** Keep the screen full height in tabs because bottom controls position themselves above the floating bar. */
  bottom?: boolean
  top?: boolean
}

export function TsScreen({ bottom = true, style, top = true, ...props }: TsScreenProps) {
  const insets = useSafeAreaInsets()
  const tabBarSpace = useTabBarSpace()
  useDarkStatusBar()
  return (
    <View
      style={[
        {
          backgroundColor: TS.bg,
          flex: 1,
          paddingBottom: bottom && tabBarSpace === 0 ? insets.bottom : 0,
          paddingTop: top ? insets.top : 0,
        },
        style,
      ]}
      {...props}
    />
  )
}
