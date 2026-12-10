import { Pressable, View } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

type TsSegmentedProps<T extends string> = {
  /** What the control picks, for screen readers ("Radius in metres"). */
  accessibilityLabel?: string
  onChange: (v: T) => void
  options: readonly { label: string; value: T }[]
  value: T
}

/**
 * A few mutually exclusive options in one 40 dp bar on a fill ground; the picked one is a white tile with a soft
 * shadow. The options share the width equally. Same props as PixelSegmented.
 */
export function TsSegmented<T extends string>({ accessibilityLabel, onChange, options, value }: TsSegmentedProps<T>) {
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="tablist"
      style={{ backgroundColor: TS.fill, borderRadius: 12, flexDirection: 'row', height: 40, padding: 3 }}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            accessibilityLabel={o.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            hitSlop={{ bottom: 5, top: 5 }}
            key={o.value}
            onPress={() => onChange(o.value)}
            style={{
              alignItems: 'center',
              backgroundColor: on ? TS.surface : undefined,
              borderRadius: 9,
              boxShadow: on ? '0 1px 3px rgba(10,11,13,0.1)' : undefined,
              flex: 1,
              justifyContent: 'center',
            }}
          >
            <TsText
              className={on ? 'font-inter-semibold' : 'font-inter-medium text-ts-text-2'}
              numberOfLines={1}
              style={{ fontSize: 14, lineHeight: 20 }}
            >
              {o.label}
            </TsText>
          </Pressable>
        )
      })}
    </View>
  )
}
