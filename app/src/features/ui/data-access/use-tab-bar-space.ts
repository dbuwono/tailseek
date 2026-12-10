import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** The height of the floating tab bar's pill and its gap above the bottom inset, in dp. */
export const TS_TAB_BAR_HEIGHT = 60
export const TS_TAB_BAR_GAP = 12

/**
 * The room to leave at the bottom of a screen so that the floating tab bar covers nothing: the bottom inset, the gap,
 * the pill, and 8 dp of air above it. A v3 list takes it as bottom padding and scrolls under the bar.
 */
export function useTabBarSpace() {
  return useSafeAreaInsets().bottom + TS_TAB_BAR_GAP + TS_TAB_BAR_HEIGHT + 8
}
