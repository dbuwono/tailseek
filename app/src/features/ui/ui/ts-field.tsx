import { useState } from 'react'
import { TextInput, type TextInputProps, View } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

type TsFieldProps = TextInputProps & {
  /** Turns the edge red and shows this message under the field. */
  error?: string
  /** Shown at the right of the label, in grey: a counter ("21 / 40"). */
  hint?: string
  label?: string
}

/**
 * A text field: a small grey label, then a 52 dp white box with a hairline. Focus turns the hairline jade; an error
 * turns it red and shows the message below. It takes every TextInput prop; `multiline` grows the box from 104 dp.
 */
export function TsField({ error, hint, label, onBlur, onFocus, ...input }: TsFieldProps) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={{ gap: 8 }}>
      {label || hint ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <TsText className="font-inter-semibold" variant="meta">
            {label}
          </TsText>
          {hint ? (
            <TsText className="font-inter-medium text-ts-text-3" variant="meta">
              {hint}
            </TsText>
          ) : null}
        </View>
      ) : null}
      <TextInput
        accessibilityLabel={label ?? input.placeholder}
        className="font-inter text-[17px] text-ts-text"
        cursorColor={TS.accent}
        onBlur={(e) => {
          setFocused(false)
          onBlur?.(e)
        }}
        onFocus={(e) => {
          setFocused(true)
          onFocus?.(e)
        }}
        placeholderTextColor={TS.text3}
        selectionColor={TS.accentSoft}
        style={{
          backgroundColor: TS.surface,
          borderColor: error ? TS.down : focused ? TS.accent : TS.line,
          borderRadius: 14,
          borderWidth: 1,
          boxShadow: TS_CARD_SHADOW,
          height: input.multiline ? undefined : 52,
          minHeight: input.multiline ? 104 : undefined,
          paddingHorizontal: 16,
          paddingVertical: input.multiline ? 14 : 0,
          textAlignVertical: input.multiline ? 'top' : 'center',
        }}
        {...input}
      />
      {error ? (
        <TsText accessibilityLiveRegion="polite" style={{ color: TS.down }} variant="meta">
          {error}
        </TsText>
      ) : null}
    </View>
  )
}
