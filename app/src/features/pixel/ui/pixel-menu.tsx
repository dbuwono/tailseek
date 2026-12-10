import { Children, Fragment, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

type PixelMenuRowProps = {
  accessibilityRole?: 'button' | 'link'
  danger?: boolean
  disabled?: boolean
  label: string
  onPress: () => void
}

/** One tappable settings row: the label on the left, a chevron on the right. 52 dp tall. */
export function PixelMenuRow({ accessibilityRole = 'button', danger, disabled, label, onPress }: PixelMenuRowProps) {
  const color = danger ? PX.coralText : PX.cream
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        alignItems: 'center',
        backgroundColor: pressed ? PX.raised : undefined,
        flexDirection: 'row',
        height: 52,
        justifyContent: 'space-between',
        opacity: disabled ? 0.5 : 1,
        paddingHorizontal: 14,
      })}
    >
      <PixelText style={{ color }}>{label}</PixelText>
      <View style={{ transform: [{ scaleX: -1 }] }}>
        <PixelIcon color={danger ? PX.coralText : PX.dim} name="back" />
      </View>
    </Pressable>
  )
}

/** A titled panel of menu rows with a hairline between them. */
export function PixelMenu({ children, title }: { children: ReactNode; title?: string }) {
  const rows = Children.toArray(children)
  return (
    <View className="gap-2">
      {title ? <PixelText variant="label">{title}</PixelText> : null}
      <PixelPanel>
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 ? <View style={{ backgroundColor: PX.edge, height: 1, marginHorizontal: 14 }} /> : null}
            {row}
          </Fragment>
        ))}
      </PixelPanel>
    </View>
  )
}
