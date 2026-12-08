import type { RoomWave, VisibleMember } from '@tailseek/sdk'
import { View } from 'react-native'

import { PixelAvatar } from '@/features/discover/ui/pixel-avatar'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { memberName } from '@/features/rooms/util/member-name'

type Props = {
  busy: boolean
  error: string | null
  members: VisibleMember[]
  onAccept: (waveId: string) => void
  onDecline: (waveId: string) => void
  waves: RoomWave[]
}

/** The newest pending wave to you, with APPROVE and DECLINE; a count says how many more wait. */
export function IncomingWave({ busy, error, members, onAccept, onDecline, waves }: Props) {
  const wave = waves[0]
  if (!wave) return null
  const name = memberName(members.find((m) => m.address === wave.from) ?? { address: wave.from, skrName: null })
  return (
    <PixelPanel accent={PX.gold}>
      <View className="gap-2 p-3">
        <View className="flex-row items-center gap-3">
          <PixelAvatar seed={wave.from} size={32} />
          <PixelText className="flex-1" numberOfLines={2}>{`${name} waved at you`}</PixelText>
          {waves.length > 1 ? <PixelText variant="label">{`+${waves.length - 1} more`}</PixelText> : null}
        </View>
        <View className="flex-row gap-2">
          <View className="flex-1">
            <PixelButton disabled={busy} label="APPROVE" onPress={() => onAccept(wave.waveId)} variant="success" />
          </View>
          <View className="flex-1">
            <PixelButton disabled={busy} label="DECLINE" onPress={() => onDecline(wave.waveId)} variant="secondary" />
          </View>
        </View>
        <View accessibilityLiveRegion="polite">{error ? <PixelText variant="small">{error}</PixelText> : null}</View>
      </View>
    </PixelPanel>
  )
}
