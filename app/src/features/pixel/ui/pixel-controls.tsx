import { Pressable, View } from 'react-native'

import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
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
          boxShadow: edge(PX.ink) + (value ? `, 0 0 12px ${PX.emberGlowStrong}` : ''),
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
        {value ? <PixelIcon color={PX.checkInk} name="check" /> : null}
      </View>
      <PixelText style={{ color: value ? PX.cream : PX.lavender }}>{label}</PixelText>
    </Pressable>
  )
}

type PixelOptionProps = {
  accessibilityLabel?: string
  disabled?: boolean
  /** Share a row equally with the other options. */
  fill?: boolean
  label: string
  /** A short line under the label, for options that need explaining (presets). */
  line?: string
  onPress: () => void
  /** `radio` shows a square that fills when picked; `tab` shows the tab bar's underline. */
  role?: 'radio' | 'tab'
  selected: boolean
}

/** One selectable cell: radius chips, presets and tabs. Picked is magenta-edged, raised, and marked by more than colour. */
export function PixelOption({
  accessibilityLabel,
  disabled,
  fill,
  label,
  line,
  onPress,
  role = 'radio',
  selected,
}: PixelOptionProps) {
  const tab = role === 'tab'
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole={role}
      accessibilityState={tab ? { disabled, selected } : { checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={fill ? { flex: 1 } : undefined}
    >
      <PixelPanel edge={selected ? PX.magenta : PX.edge} fill={selected ? PX.raised : PX.panel}>
        <View
          style={{
            alignItems: line ? 'flex-start' : 'center',
            gap: 4,
            justifyContent: 'center',
            minHeight: 38,
            paddingHorizontal: line ? 10 : 4,
            paddingVertical: line ? 10 : 0,
          }}
        >
          <View className="flex-row items-center" style={{ gap: 6 }}>
            {tab ? null : (
              <View
                style={{ borderColor: selected ? PX.amber : PX.dim, borderWidth: 2, height: 10, padding: 1, width: 10 }}
              >
                {selected ? <View style={{ backgroundColor: PX.amber, flex: 1 }} /> : null}
              </View>
            )}
            <PixelText
              numberOfLines={1}
              style={{ color: selected ? (tab ? PX.cream : PX.amber) : PX.lavender, fontSize: line ? 11 : 10 }}
              variant="button"
            >
              {label}
            </PixelText>
          </View>
          {line ? <PixelText variant="small">{line}</PixelText> : null}
        </View>
        {tab && selected ? (
          <View
            style={{
              backgroundImage: `linear-gradient(90deg, ${PX.amber}, ${PX.magenta})`,
              bottom: 0,
              height: 3,
              left: 6,
              position: 'absolute',
              right: 6,
            }}
          />
        ) : null}
      </PixelPanel>
    </Pressable>
  )
}

/** A few mutually exclusive options in one bar (Radar / Stats / Quests): equal-width tabs across the row. */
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
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8 }}>
      {options.map((o) => (
        <PixelOption
          fill
          key={o.value}
          label={o.label}
          onPress={() => onChange(o.value)}
          role="tab"
          selected={o.value === value}
        />
      ))}
    </View>
  )
}
