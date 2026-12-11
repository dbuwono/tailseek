import { LEGAL_PATHS } from '@tailseek/sdk'
import Constants from 'expo-constants'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, Pressable, ScrollView } from 'react-native'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { ellipsify } from '@/features/core/util/ellipsify'
import { DeleteAccount } from '@/features/safety/ui/delete-account'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { PresetIcon } from '@/features/ui/ui/preset-icon'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsIconExtra, type TsIconExtraName } from '@/features/ui/ui/ts-icon-extra'
import { TsLargeTitle } from '@/features/ui/ui/ts-large-title'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const openLegal = (path: string) => void Linking.openURL(`${API_URL}${path}`).catch(() => undefined)

const icon = (name: TsIconExtraName) => <TsIconExtra color={TS.text2} name={name} />

/** A row that opens a web page: a link for screen readers, where `TsRow` on its own is a button. */
function LinkRow({
  last,
  name,
  onPress,
  title,
}: {
  last?: boolean
  name: TsIconExtraName
  onPress: () => void
  title: string
}) {
  return (
    <Pressable
      accessibilityLabel={title}
      accessibilityRole="link"
      onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: pressed ? TS.tabOn : undefined })}
    >
      <TsRow chevron last={last} leading={icon(name)} title={title} />
    </Pressable>
  )
}

/**
 * Settings, behind the gear on Me: what you share (both rows open the privacy and token picker), the legal pages,
 * sign out and, last, delete account.
 */
export function SettingsFeature() {
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { session, setSession, signOut } = useSession()
  const [signingOut, setSigningOut] = useState(false)
  const profile = session?.profile
  const hidden = profile?.hiddenTokens.length ?? 0
  const edit = () => session && setSession({ ...session, pickerDone: false })

  return (
    <TsScreen>
      <TsHeader onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: tabBarSpace }}>
        <TsLargeTitle
          subtitle={profile ? `Signed in as ${profile.skrName ?? ellipsify(profile.address, 4)}` : null}
          title="Settings"
        />
        {profile ? (
          <>
            <TsSectionHeader small title="Privacy" />
            <TsRow
              chevron
              leading={<PresetIcon preset={profile.preset} />}
              onPress={edit}
              title="Privacy preset"
              value={profile.preset[0].toUpperCase() + profile.preset.slice(1)}
            />
            <TsRow
              chevron
              last
              leading={icon('coin')}
              onPress={edit}
              title="Tokens on your card"
              value={hidden === 0 ? 'None hidden' : `${hidden} hidden`}
            />
          </>
        ) : null}
        <TsSectionHeader small title="About" />
        <LinkRow name="shield" onPress={() => openLegal(LEGAL_PATHS.privacy)} title="Privacy policy" />
        <LinkRow last name="doc" onPress={() => openLegal(LEGAL_PATHS.terms)} title="Terms" />
        <TsSectionHeader small title="Account" />
        <TsRow
          disabled={signingOut}
          leading={icon('signOut')}
          onPress={() => {
            tapLight()
            setSigningOut(true)
            void signOut()
              .catch(() => undefined)
              .finally(() => setSigningOut(false))
          }}
          title={signingOut ? 'Signing out…' : 'Sign out'}
        />
        <DeleteAccount />
        <TsText style={{ paddingHorizontal: TS_GUTTER, paddingTop: 16, textAlign: 'center' }} variant="meta">
          {`Tailseek ${Constants.expoConfig?.version ?? ''}`.trim()}
        </TsText>
      </ScrollView>
    </TsScreen>
  )
}
