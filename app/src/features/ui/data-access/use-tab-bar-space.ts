import { createContext, useContext } from 'react'

export const TS_TAB_BAR_HEIGHT = 56
export const TS_TAB_BAR_GAP = 12

export const TS_TAB_BAR_AIR = 16

/** Reserve this space so interactive content is not obscured by the floating bar. */
export const tabBarSpace = (insetBottom: number) => insetBottom + TS_TAB_BAR_GAP + TS_TAB_BAR_HEIGHT + TS_TAB_BAR_AIR

/** The bar is hidden on a pushed screen, so only the gesture area and the air stay clear. */
export const detailSpace = (insetBottom: number) => insetBottom + TS_TAB_BAR_AIR

const TabBarSpace = createContext(0)

export const TabBarSpaceProvider = TabBarSpace.Provider

/** Use bottom offsets because the floating bar takes no space in the screen's layout. */
export function useTabBarSpace() {
  return useContext(TabBarSpace)
}
