import type { PublicRoom, Preset } from '@tailseek/sdk'
import { useEffect, useMemo, useState } from 'react'
import { Animated, PanResponder, Pressable, View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { useJoinRoom } from '@/features/discover/data-access/use-join-room'
import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

const SHEET_HEIGHT = 480
const SWIPE_CLOSE = 50

const CHOICES: { line: string; preset: Preset }[] = [
  { line: 'Only counted. Nobody sees anything about you.', preset: 'ghost' },
  { line: 'Members see your tokens, hold time and conviction. You can get waves.', preset: 'social' },
  { line: 'Social, plus your .skr name, value range, photo and meet point.', preset: 'open' },
]

/**
 * Picks how you show up in this room, then joins. The choice is for this join only: the profile keeps its preset.
 * ponytail: Customize (A4 step 2, per-field switches) comes later; the three presets are the whole picker for now.
 */
export function PresetSheet({ onClose, room }: { onClose: () => void; room: PublicRoom }) {
  const reduce = useReduceMotion()
  const { profile } = useSession()
  const [preset, setPreset] = useState<Preset>(profile?.preset ?? 'ghost')
  const join = useJoinRoom(room.id)
  const busy = join.isPending
  const [y] = useState(() => new Animated.Value(SHEET_HEIGHT))
  useEffect(() => {
    if (reduce) y.setValue(0)
    else Animated.timing(y, { duration: 220, toValue: 0, useNativeDriver: true }).start()
  }, [reduce, y])
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => !busy && g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => g.dy > SWIPE_CLOSE && !busy && onClose(),
      }),
    [busy, onClose],
  )

  return (
    <Animated.View
      style={{ bottom: 12, left: 12, position: 'absolute', right: 12, transform: [{ translateY: y }] }}
      {...pan.panHandlers}
    >
      <PixelPanel edge={PX.magenta} fill={`${PX.panel}F2`}>
        <View className="gap-3 p-4">
          <View className="flex-row items-start justify-between gap-3">
            <PixelText className="flex-1" numberOfLines={2} variant="title">
              {`JOIN ${room.name}`}
            </PixelText>
            <Pressable
              accessibilityLabel="Close"
              accessibilityRole="button"
              disabled={join.isPending}
              hitSlop={12}
              onPress={onClose}
            >
              <PixelIcon color={PX.cream} name="close" />
            </Pressable>
          </View>
          <View accessibilityRole="radiogroup" className="gap-2">
            {CHOICES.map((c) => {
              const checked = c.preset === preset
              return (
                <Pressable
                  accessibilityLabel={`${c.preset}. ${c.line}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked, disabled: join.isPending }}
                  disabled={join.isPending}
                  key={c.preset}
                  onPress={() => setPreset(c.preset)}
                  style={{
                    backgroundColor: checked ? PX.raised : 'transparent',
                    borderColor: checked ? PX.magenta : PX.edge,
                    borderWidth: 2,
                    gap: 4,
                    padding: 10,
                  }}
                >
                  <PixelText style={checked ? { color: PX.amber } : undefined} variant="label">
                    {c.preset.toUpperCase()}
                  </PixelText>
                  <PixelText variant="small">{c.line}</PixelText>
                </Pressable>
              )
            })}
          </View>
          {join.errorMessage ? (
            <PixelText accessibilityLiveRegion="polite" style={{ color: PX.coral }} variant="small">
              {join.errorMessage}
            </PixelText>
          ) : null}
          <PixelButton
            disabled={join.isPending}
            label={join.isPending ? 'CHECKING LOCATION…' : `JOIN AS ${preset.toUpperCase()}`}
            onPress={() => join.mutate(preset, { onSuccess: onClose })}
          />
        </View>
      </PixelPanel>
    </Animated.View>
  )
}
