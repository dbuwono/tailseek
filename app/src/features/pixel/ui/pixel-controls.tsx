import { Pressable, View } from 'react-native'

import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

const edge = (c: string, w = 2) => `0 -${w}px 0 0 ${c}, 0 ${w}px 0 0 ${c}, -${w}px 0 0 0 ${c}, ${w}px 0 0 0 ${c}`

/** On/off switch. The whole row is the touch target, so pass the row's label. */
export function PixelToggle({
  label,
  onChange,
  value,
}: {
  label: string
  onChange: (v: boolean) => void
  value: boolean
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      className="min-h-11 flex-row items-center gap-3"
      onPress={() => onChange(!value)}
    >
      <View
        style={{
          backgroundColor: value ? PX.orange : PX.raised,
          boxShadow: edge(PX.ink) + (value ? ', 0 0 12px #FF7A2F88' : ''),
          height: 24,
          width: 48,
        }}
      >
        <View
          style={{
            backgroundColor: value ? PX.cream : PX.dim,
            height: 18,
            left: value ? 27 : 3,
            position: 'absolute',
            top: 3,
            width: 18,
          }}
        />
      </View>
      <PixelText style={{ color: value ? PX.cream : PX.lavender }}>{label}</PixelText>
    </Pressable>
  )
}

export function PixelCheckbox({
  label,
  onChange,
  value,
}: {
  label: string
  onChange: (v: boolean) => void
  value: boolean
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      className="min-h-11 flex-row items-center gap-3"
      onPress={() => onChange(!value)}
    >
      <View
        style={{
          alignItems: 'center',
          backgroundColor: value ? PX.green : PX.sunk,
          boxShadow: edge(value ? PX.ink : PX.edge),
          height: 22,
          justifyContent: 'center',
          width: 22,
        }}
      >
        {value ? <PixelIcon color="#0E2A12" name="check" /> : null}
      </View>
      <PixelText style={{ color: value ? PX.cream : PX.lavender }}>{label}</PixelText>
    </Pressable>
  )
}

/** A few mutually exclusive options in one bar (Nearby / Same bag / All). */
export function PixelSegmented<T extends string>({
  onChange,
  options,
  value,
}: {
  onChange: (v: T) => void
  options: readonly { label: string; value: T }[]
  value: T
}) {
  return (
    <View
      accessibilityRole="tablist"
      style={{ backgroundColor: PX.sunk, boxShadow: edge(PX.edge, 3), flexDirection: 'row', gap: 3, padding: 3 }}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            key={o.value}
            onPress={() => onChange(o.value)}
            style={{
              alignItems: 'center',
              backgroundColor: on ? PX.raised : 'transparent',
              boxShadow: on ? `inset 0 2px 0 0 ${PX.edgeLight}, inset 0 -2px 0 0 ${PX.orange}` : undefined,
              flex: 1,
              height: 38,
              justifyContent: 'center',
            }}
          >
            <PixelText style={{ color: on ? PX.cream : PX.lavender, fontSize: 11 }} variant="button">
              {o.label}
            </PixelText>
          </Pressable>
        )
      })}
    </View>
  )
}
