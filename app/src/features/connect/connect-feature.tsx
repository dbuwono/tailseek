import { LEGAL_PATHS } from '@tailseek/sdk'
import { Linking, Pressable, useWindowDimensions, View } from 'react-native'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { useWalletConnect } from '@/features/connect/data-access/use-wallet-connect'
import { useWallet } from '@/features/core/data-access/use-wallet'
import { TsAvatarStack } from '@/features/ui/ui/ts-avatar'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsLockup } from '@/features/ui/ui/ts-logo'
import { TsNotice } from '@/features/ui/ui/ts-notice'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_CARD_SHADOW, TS_GUTTER } from '@/features/ui/util/ts-colors'

// Example people in the hero: fixed seeds, so it looks the same every launch.
const FACES = ['rina.skr', 'budi.skr', 'dimas.skr']

/** The hero: an example room poster with a pill of the people in it who hold your bag. A picture, not data. */
function Hero({ size }: { size: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ alignItems: 'center' }}>
      <View style={{ borderRadius: 24, boxShadow: TS_CARD_SHADOW }}>
        <TsRoomPoster name="Solana Jakarta" radius={24} roomId="welcome" size={size} />
      </View>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: TS.surface,
          borderColor: TS.line,
          borderRadius: 28,
          borderWidth: 1,
          boxShadow: TS_CARD_SHADOW,
          flexDirection: 'row',
          gap: 10,
          height: 56,
          marginTop: -24,
          paddingLeft: 12,
          paddingRight: 18,
        }}
      >
        <TsAvatarStack addresses={FACES} size={32} />
        <TsText className="font-inter-semibold" style={{ lineHeight: 20 }}>
          3 here hold your bag
        </TsText>
      </View>
    </View>
  )
}

function LegalLink({ label, path }: { label: string; path: string }) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="link"
      onPress={() => void Linking.openURL(`${API_URL}${path}`).catch(() => undefined)}
      style={{ justifyContent: 'center', minHeight: 44, paddingHorizontal: 8 }}
    >
      <TsText className="font-inter-medium" style={{ fontSize: 12, lineHeight: 16 }} variant="meta">
        {label}
      </TsText>
    </Pressable>
  )
}

/** The first screen: what the app is, and one way in. Shown until a wallet is connected. */
export function ConnectFeature() {
  const { connect } = useWallet()
  const { connecting, handleConnect, problem } = useWalletConnect(connect)
  const { height, width } = useWindowDimensions()

  return (
    <TsScreen>
      <View style={{ flex: 1, paddingHorizontal: TS_GUTTER }}>
        <View style={{ paddingTop: 20 }}>
          <TsLockup size={36} />
        </View>

        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Hero size={Math.min(240, width - 150, height * 0.28)} />
        </View>

        <View style={{ gap: 12, paddingBottom: 28 }}>
          <TsText
            accessibilityRole="header"
            style={{ fontSize: 34, letterSpacing: -1.19, lineHeight: 40 }}
            variant="title"
          >
            {'Spot your people\nat any event.'}
          </TsText>
          <TsText className="text-ts-text-2">
            {'Hold the same bag. Find them in the room.\nWave, meet, shake hands.'}
          </TsText>
        </View>

        <View style={{ gap: 12 }}>
          {problem ? <TsNotice text={problem.text} title={problem.title} tone={problem.tone} /> : null}
          <TsButton
            disabled={connecting}
            label={connecting ? 'Connecting…' : 'Connect wallet'}
            onPress={() => {
              tapLight()
              void handleConnect()
            }}
          />
        </View>
        <TsText
          className="text-center text-ts-text-3"
          style={{ fontSize: 12, lineHeight: 16, marginTop: 12 }}
          variant="meta"
        >
          Shares your wallet address only and can&apos;t move funds. By continuing you agree to the Terms and Privacy
          Policy.
        </TsText>
        <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
          <LegalLink label="Terms" path={LEGAL_PATHS.terms} />
          <LegalLink label="Privacy Policy" path={LEGAL_PATHS.privacy} />
        </View>
      </View>
    </TsScreen>
  )
}
