import * as Linking from 'expo-linking'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import Animated, { ZoomIn } from 'react-native-reanimated'

import { explorerUrl } from '@/features/cluster/data-access/cluster-store'
import { useOpenChat } from '@/features/network/data-access/use-open-profile'
import { useHandshake } from '@/features/rooms/data-access/use-handshake'
import { SIGNING_CANCELLED } from '@/features/rooms/util/handshake-error'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsText } from '@/features/ui/ui/ts-text'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'
import { tapLight } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

type Props = {
  address: string
  name: string
  /** Keep the sheet open while signing so wallet errors remain visible. */
  onClose?: () => void
  roomName?: string
  waveId: string
}

/** Animate a seal only when the handshake completes on screen so reopening does not replay it. */
export function HandshakeAction({ address, name, onClose, roomName, waveId }: Props) {
  const { error, running, signature, start, status } = useHandshake(waveId)
  const openChat = useOpenChat()
  const [sealedBefore] = useState(status === 'complete')
  return (
    <View style={{ gap: 8 }}>
      {status === null ? (
        <>
          <TsButton
            disabled={running}
            label={running ? (signature ? 'Confirming…' : 'Signing…') : 'Handshake'}
            onPress={() => {
              tapLight()
              start()
            }}
          />
          <TsText className="text-center" variant="meta">
            Sign one memo. It goes onchain as proof you met.
          </TsText>
        </>
      ) : null}
      {status === 'waiting' ? (
        <View style={{ backgroundColor: TS.fill, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14 }}>
          <TsText accessibilityLiveRegion="polite">{`Signed. Waiting for ${name}.`}</TsText>
        </View>
      ) : null}
      {status === 'complete' ? (
        <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', paddingTop: 4 }}>
          <Animated.View
            entering={sealedBefore ? undefined : ZoomIn.springify().damping(11).stiffness(170)}
            style={{
              alignItems: 'center',
              backgroundColor: TS.accentSoft,
              borderRadius: 40,
              height: 80,
              justifyContent: 'center',
              width: 80,
            }}
          >
            <View
              style={{
                alignItems: 'center',
                backgroundColor: TS.accent,
                borderRadius: 27,
                height: 54,
                justifyContent: 'center',
                width: 54,
              }}
            >
              <TsIcon color={TS.surface} name="check" size={30} strokeWidth={2.25} />
            </View>
          </Animated.View>
          <TsText className="text-center" style={{ marginTop: 14 }} variant="title">
            {sealedBefore ? 'Handshake sealed' : '+1 handshake'}
          </TsText>
          <TsText className="text-center text-ts-text-2" style={{ marginTop: 4 }}>
            {`You and ${name} shook hands${roomName ? ` at ${withoutDemoPrefix(roomName)}` : ''}.`}
          </TsText>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <TsText className="text-ts-text-2" style={{ fontSize: 14 }}>
              {signature ? 'Sealed onchain ·' : 'Sealed onchain'}
            </TsText>
            {signature ? (
              <Pressable
                accessibilityLabel="View on explorer"
                accessibilityRole="link"
                onPress={() => void Linking.openURL(explorerUrl(signature))}
                style={{ justifyContent: 'center', minHeight: 44 }}
              >
                <TsText className="font-inter-medium" style={{ color: TS.accent, fontSize: 14 }}>
                  View on explorer
                </TsText>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
      {status === 'complete' ? (
        <TsButton
          icon="chat"
          label="Message"
          onPress={() => {
            tapLight()
            onClose?.()
            openChat(address)
          }}
          variant="secondary"
        />
      ) : null}
      <View accessibilityLiveRegion="polite">
        {error ? (
          <TsText
            className="text-center"
            style={{ color: error === SIGNING_CANCELLED ? TS.text2 : TS.down }}
            variant="meta"
          >
            {error}
          </TsText>
        ) : null}
      </View>
      {onClose ? (
        <TsButton
          disabled={running}
          label={status === 'complete' ? 'Done' : 'Later'}
          onPress={onClose}
          variant="secondary"
        />
      ) : null}
    </View>
  )
}
