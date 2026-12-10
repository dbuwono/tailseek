import { LEGAL_PATHS } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, ScrollView } from 'react-native'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelMenu, PixelMenuRow } from '@/features/pixel/ui/pixel-menu'
import { GUTTER } from '@/features/pixel/util/pixel-layout'
import { DeleteAccount } from '@/features/safety/ui/delete-account'

const openLegal = (path: string) => void Linking.openURL(`${API_URL}${path}`).catch(() => undefined)

/** Settings, behind the gear on Me: sign out, the legal pages and, last and apart, delete account. */
export function SettingsFeature() {
  const router = useRouter()
  const { signOut } = useSession()
  const [signingOut, setSigningOut] = useState(false)

  return (
    <NightSky>
      <PixelHeader onBack={() => router.back()} title="SETTINGS" />
      <ScrollView contentContainerStyle={{ gap: 20, paddingBottom: 24, paddingHorizontal: GUTTER }}>
        <PixelMenu title="ACCOUNT">
          <PixelMenuRow
            disabled={signingOut}
            label={signingOut ? 'Signing out…' : 'Sign out'}
            onPress={() => {
              setSigningOut(true)
              void signOut()
                .catch(() => undefined)
                .finally(() => setSigningOut(false))
            }}
          />
        </PixelMenu>
        <PixelMenu title="ABOUT">
          <PixelMenuRow
            accessibilityRole="link"
            label="Privacy policy"
            onPress={() => openLegal(LEGAL_PATHS.privacy)}
          />
          <PixelMenuRow accessibilityRole="link" label="Terms" onPress={() => openLegal(LEGAL_PATHS.terms)} />
        </PixelMenu>
        <DeleteAccount />
      </ScrollView>
    </NightSky>
  )
}
