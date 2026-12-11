import { createContext, useContext } from 'react'

/** The height of the floating tab bar's pill and its gap above the bottom inset, in dp. */
export const TS_TAB_BAR_HEIGHT = 56
export const TS_TAB_BAR_GAP = 12

/** The air between the last thing on a screen and the top of the bar. */
export const TS_TAB_BAR_AIR = 16

/**
 * What the floating tab bar covers at the bottom of a screen, and 16 dp of air: the bottom inset, the gap, the pill.
 * Screens run to the bottom edge behind the bar, so this is the bottom padding of whatever must stay clear of it.
 */
export const tabBarSpace = (insetBottom: number) => insetBottom + TS_TAB_BAR_GAP + TS_TAB_BAR_HEIGHT + TS_TAB_BAR_AIR

/** The bar is hidden on a pushed screen, so only the gesture area and the air stay clear. */
export const detailSpace = (insetBottom: number) => insetBottom + TS_TAB_BAR_AIR

const TabBarSpace = createContext(0)

/** Wraps the tabs, with `tabBarSpace(insets.bottom)` as its value. Outside it there is no tab bar and the space is 0. */
export const TabBarSpaceProvider = TabBarSpace.Provider

/**
 * The room to keep clear at the bottom of a screen in the tabs: the bar, the gesture area under it and 16 dp of air; 0
 * on a screen outside the tabs (Connect, sign-in). A `TsScreen` runs to the bottom edge behind the bar, so a list takes
 * this as its bottom content padding, and a panel, sheet or button at the bottom as its bottom padding or offset.
 * `NightSky` still ends above the bar. On a pushed screen `TsTabScreen` makes it `detailSpace`.
 */
export function useTabBarSpace() {
  return useContext(TabBarSpace)
}
