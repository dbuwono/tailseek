import * as Linking from 'expo-linking'
import { Pressable, View } from 'react-native'

import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { useHandshake } from '@/features/rooms/data-access/use-handshake'

/** The HANDSHAKE button of an accepted wave and where it stands: signing, waiting for the other person, or done. */
export function HandshakeAction({ name, waveId }: { name: string; waveId: string }) {
  const { error, onDevnet, running, signature, start, status } = useHandshake(waveId)
  return (
    <View className="gap-2">
      {status === null ? (
        <PixelButton
          disabled={running || !onDevnet}
          label={running ? (signature ? 'CONFIRMING…' : 'SIGNING…') : 'HANDSHAKE'}
          onPress={start}
          variant="success"
        />
      ) : null}
      {status === 'waiting' ? <PixelText variant="small">{`Signed. Waiting for ${name}.`}</PixelText> : null}
      {status === 'complete' ? (
        <View className="gap-1">
          <PixelText variant="small">Handshake on devnet ✓</PixelText>
          {signature ? (
            <Pressable
              accessibilityLabel="View on explorer"
              accessibilityRole="link"
              onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${signature}?cluster=devnet`)}
              style={{ justifyContent: 'center', minHeight: 44 }}
            >
              <PixelText style={{ color: PX.gold }} variant="small">
                View on explorer
              </PixelText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View accessibilityLiveRegion="polite">{error ? <PixelText variant="small">{error}</PixelText> : null}</View>
    </View>
  )
}
