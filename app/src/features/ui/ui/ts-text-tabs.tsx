import { Pressable, View } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type TsTextTabsProps<T extends string> = {
  /** What the tabs switch, for screen readers ("Profile sections"). */
  accessibilityLabel?: string
  onChange: (v: T) => void
  options: readonly { label: string; value: T }[]
  value: T
}

/**
 * Text tabs over a hairline, at the page gutter: the picked one is in the text colour with a 2 dp jade underline, the
 * others are grey. 44 dp tall. For the sections of one page (Card / Events / Handshakes); `TsSegmented` is for a
 * setting.
 */
export function TsTextTabs<T extends string>({ accessibilityLabel, onChange, options, value }: TsTextTabsProps<T>) {
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="tablist"
      style={{
        borderBottomColor: TS.line,
        borderBottomWidth: 1,
        flexDirection: 'row',
        gap: 24,
        height: 44,
        marginHorizontal: TS_GUTTER,
      }}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            accessibilityLabel={o.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            hitSlop={{ left: 12, right: 12 }}
            key={o.value}
            onPress={() => {
              if (!on) tapSelection()
              onChange(o.value)
            }}
            style={{
              borderBottomColor: on ? TS.accent : 'transparent',
              borderBottomWidth: 2,
              height: 44,
              justifyContent: 'center',
              // Over the hairline of the bar, so the underline replaces it.
              marginBottom: -1,
            }}
          >
            <TsText
              className={on ? 'font-inter-semibold' : 'font-inter-medium text-ts-text-2'}
              numberOfLines={1}
              style={{ fontSize: 16, lineHeight: 22 }}
            >
              {o.label}
            </TsText>
          </Pressable>
        )
      })}
    </View>
  )
}
