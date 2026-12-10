import { createContext, useContext } from 'react'

/** The height of the floating tab bar's pill and its gap above the bottom inset, in dp. */
export const TS_TAB_BAR_HEIGHT = 60
export const TS_TAB_BAR_GAP = 12

/** The room the floating tab bar needs at the bottom of a screen: the bottom inset, the gap, the pill, and 8 dp of air. */
export const tabBarSpace = (insetBottom: number) => insetBottom + TS_TAB_BAR_GAP + TS_TAB_BAR_HEIGHT + 8

const TabBarSpace = createContext(0)

/** Wraps the tabs, with `tabBarSpace(insets.bottom)` as its value. Outside it there is no tab bar and the space is 0. */
export const TabBarSpaceProvider = TabBarSpace.Provider

/**
 * The room to leave at the bottom of a screen so that the floating tab bar covers nothing; 0 on a screen outside the
 * tabs (Connect, sign-in). `TsScreen` and `NightSky` leave it for you; a list that scrolls under the bar takes it as
 * its bottom padding.
 */
export function useTabBarSpace() {
  return useContext(TabBarSpace)
}
