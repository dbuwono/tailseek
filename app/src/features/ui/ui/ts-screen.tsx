import { View, type ViewProps } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useDarkStatusBar } from '@/features/ui/data-access/use-dark-status-bar'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TS } from '@/features/ui/util/ts-colors'

type TsScreenProps = ViewProps & {
  /**
   * Leave room at the bottom: for the floating tab bar in the tabs, for the gesture bar outside them. Turn it off for
   * a list that scrolls under the bar, and give the list `useTabBarSpace()` as bottom padding.
   */
  bottom?: boolean
  /** Leave room for the status bar. Turn it off for a screen that draws under it (a map, a cover band). */
  top?: boolean
}

/**
 * The root of every light v3 screen: the `#F6F7F6` ground, the safe area at the top, room for the floating tab bar at
 * the bottom, and dark status bar icons while the screen shows. Put a floating `TsSheet` directly inside it.
 */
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
          paddingBottom: bottom ? tabBarSpace || insets.bottom : 0,
          paddingTop: top ? insets.top : 0,
        },
        style,
      ]}
      {...props}
    />
  )
}
