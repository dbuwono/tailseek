import type { PickerHolding, RoomWave, VisibleMember } from '@tailseek/sdk'
import { View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

import { waveLine } from '@/features/rooms/util/member-line'
import { memberName } from '@/features/rooms/util/member-name'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

type Props = {
  busy: boolean
  error: string | null
  members: VisibleMember[]
  /** Your own tokens, for "2 in common"; undefined while they load. */
  mine?: readonly PickerHolding[]
  onAccept: (waveId: string) => void
  onDecline: (waveId: string) => void
  waves: RoomWave[]
}

/**
 * The newest pending wave to you, as a card floating over the bottom of the room with Accept and Not now; a tag says
 * how many more wait. Each wave rises in on a spring (at once with Reduce Motion). Nothing with no wave.
 */
export function IncomingWave({ busy, error, members, mine, onAccept, onDecline, waves }: Props) {
  const tabBarSpace = useTabBarSpace()
  const wave = waves[0]
  if (!wave) return null
  const from = members.find((m) => m.address === wave.from)
  const line = from ? waveLine(from, mine) : null
  return (
    <Animated.View
      entering={FadeInDown.springify().damping(18).stiffness(220)}
      key={wave.waveId}
      style={{
        backgroundColor: TS.surface,
        borderColor: TS.line,
        borderRadius: 20,
        borderWidth: 1,
        bottom: Math.max(8, tabBarSpace - 8),
        boxShadow: '0 2px 4px rgba(10,11,13,0.04), 0 12px 32px rgba(10,11,13,0.12)',
        gap: 12,
        left: 16,
        paddingHorizontal: 14,
        paddingVertical: 13,
        position: 'absolute',
        right: 16,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
        <TsAvatar address={wave.from} demo={from?.demo} />
        <View style={{ flex: 1 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
            <TsText numberOfLines={1} style={{ flexShrink: 1, fontSize: 15 }} variant="rowTitle">
              {memberName(from ?? { address: wave.from, skrName: null })}
            </TsText>
            {from?.verified ? <TsSeal /> : null}
            {from?.demo ? <TsTag label="DEMO" tone="outline" /> : null}
            <TsText numberOfLines={1} style={{ fontSize: 15 }} variant="rowTitle">
              waved at you
            </TsText>
          </View>
          {line ? (
            <TsText numberOfLines={1} variant="meta">
              {line}
            </TsText>
          ) : null}
        </View>
        {waves.length > 1 ? <TsTag label={`+${waves.length - 1} more`} tone="neutral" /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <TsButton
            disabled={busy}
            label="Accept"
            onPress={() => {
              tapLight()
              onAccept(wave.waveId)
            }}
            small
          />
        </View>
        <View style={{ flex: 1 }}>
          <TsButton disabled={busy} label="Not now" onPress={() => onDecline(wave.waveId)} small variant="secondary" />
        </View>
      </View>
      <View accessibilityLiveRegion="polite">
        {error ? (
          <TsText style={{ color: TS.down }} variant="meta">
            {error}
          </TsText>
        ) : null}
      </View>
    </Animated.View>
  )
}
