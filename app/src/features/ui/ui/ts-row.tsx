import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type TsRowProps = {
  accessibilityHint?: string
  /** A grey chevron at the right edge, for a row that opens something. */
  chevron?: boolean
  /** Red title, for a row that destroys something (Delete account). */
  danger?: boolean
  disabled?: boolean
  /** The last row of its group: no hairline under it. */
  last?: boolean
  /** At the left: an avatar, a poster, a token logo, a 22 dp line icon. */
  leading?: ReactNode
  /** With it the whole row is one button. */
  onPress?: () => void
  subtitle?: string | null
  title: string
  /** After the title, e.g. the verified seal. */
  titleAfter?: ReactNode
  /** At the right, before the chevron: a tag, a price, a button, a switch. */
  trailing?: ReactNode
  /** Grey text at the right, before the chevron: the current value of a setting ("Open"). */
  value?: string
}

/**
 * One row of a list: a leading element, a title with an optional grey line under it, something at the right, and a
 * hairline below that is inset to the page gutter. A row with a subtitle is 72 dp with a 17 dp semibold title; one
 * without is 56 dp with a 16 dp medium title, as in Settings. Lists are rows, never cards.
 */
export function TsRow({
  accessibilityHint,
  chevron,
  danger,
  disabled,
  last,
  leading,
  onPress,
  subtitle,
  title,
  titleAfter,
  trailing,
  value,
}: TsRowProps) {
  const row = (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: TS.line,
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        gap: 12,
        marginHorizontal: TS_GUTTER,
        minHeight: subtitle ? 72 : 56,
        opacity: disabled ? 0.4 : 1,
        paddingVertical: 8,
      }}
    >
      {leading}
      <View style={{ flex: 1 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
          <TsText
            className={subtitle ? undefined : 'font-inter-medium'}
            numberOfLines={1}
            style={[
              { flexShrink: 1 },
              subtitle ? { fontSize: 17, lineHeight: 22 } : { lineHeight: 22 },
              danger && { color: TS.down },
            ]}
            variant="rowTitle"
          >
            {title}
          </TsText>
          {titleAfter}
        </View>
        {subtitle ? (
          <TsText numberOfLines={2} variant="meta">
            {subtitle}
          </TsText>
        ) : null}
      </View>
      {value ? (
        <TsText className="text-ts-text-2" numberOfLines={1} style={{ lineHeight: 20 }}>
          {value}
        </TsText>
      ) : null}
      {trailing}
      {chevron ? <TsIcon color={TS.text3} name="chevron" size={18} strokeWidth={2} /> : null}
    </View>
  )
  if (!onPress) return row
  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join('. ')}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: pressed ? TS.tabOn : undefined })}
    >
      {row}
    </Pressable>
  )
}
