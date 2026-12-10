import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { HeroUINativeProvider } from 'heroui-native/provider'
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { AppState, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { Uniwind } from 'uniwind'

import { SessionProvider } from '@/features/auth/data-access/session-provider'
import { WalletProvider } from '@/features/core/data-access/use-wallet'
import { TS } from '@/features/ui/util/ts-colors'

const queryClient = new QueryClient()
AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'))
// The app has one theme, night. heroui reads its dark variables, which global.css maps to the night palette.
Uniwind.setTheme('dark')

export function AppProviders({ children }: { children: ReactNode }) {
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(TS.bg).catch(() => undefined)
  }, [])

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
        <QueryClientProvider client={queryClient}>
          <WalletProvider>
            <SessionProvider>
              {/* The light ground also shows under the floating tab bar and the gesture area. */}
              <View style={{ backgroundColor: TS.bg, flex: 1 }}>
                {children}
                <StatusBar animated style="dark" />
              </View>
            </SessionProvider>
          </WalletProvider>
        </QueryClientProvider>
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  )
}
