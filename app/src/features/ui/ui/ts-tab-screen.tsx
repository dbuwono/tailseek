import type { ReactElement } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { detailSpace, TabBarSpaceProvider } from '@/features/ui/data-access/use-tab-bar-space'
import { isTabRootScreen } from '@/features/ui/util/tab-slots'

/**
 * By the screen's own name, not the current path: a root under a pushed screen keeps its padding through the
 * transition. No hooks here: the navigator calls `screenLayout` as a plain function per route, so a push would change
 * the navigator's own hook count.
 */
export function TsTabScreen({ children, route }: { children: ReactElement; route: { name: string } }) {
  if (isTabRootScreen(route.name)) return children
  return <DetailSpace>{children}</DetailSpace>
}

function DetailSpace({ children }: { children: ReactElement }) {
  const insets = useSafeAreaInsets()
  return <TabBarSpaceProvider value={detailSpace(insets.bottom)}>{children}</TabBarSpaceProvider>
}
