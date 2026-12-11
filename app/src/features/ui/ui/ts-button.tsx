import type { PressableProps } from 'react-native'

import { TsLineIcon, type TsPathName } from '@/features/ui/ui/ts-line-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

const FILL = { danger: TS.down, primary: TS.primary, secondary: TS.fill, white: TS.surface } as const

type TsButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  icon?: TsPathName
  label: string
  small?: boolean
  variant?: keyof typeof FILL
}

export function TsButton({ disabled, icon, label, small, variant = 'primary', ...props }: TsButtonProps) {
  const solid = variant === 'primary' || variant === 'danger'
  return (
    <TsPressScale
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={{
        alignItems: 'center',
        backgroundColor: FILL[variant],
        borderColor: TS.line,
        borderRadius: 26,
        borderWidth: variant === 'white' ? 1 : 0,
        flexDirection: 'row',
        gap: 8,
        height: small ? 44 : 52,
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
        paddingHorizontal: small ? 18 : 24,
      }}
      {...props}
    >
      {icon ? <TsLineIcon color={solid ? TS.surface : TS.text} name={icon} size={small ? 16 : 18} /> : null}
      <TsText
        className={solid ? 'text-ts-surface' : undefined}
        numberOfLines={1}
        style={{ fontSize: small ? 14 : 16 }}
        variant="rowTitle"
      >
        {label}
      </TsText>
    </TsPressScale>
  )
}
