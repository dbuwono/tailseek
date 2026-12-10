import type { PressableProps } from 'react-native'

import { TsLineIcon, type TsPathName } from '@/features/ui/ui/ts-line-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TS, TS_GLASS_SHADOW } from '@/features/ui/util/ts-colors'

const TONES = {
  /** On a camera or another dark ground. */
  dark: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.12)', borderWidth: 1 },
  /** On the page ground, e.g. in a header. */
  fill: { backgroundColor: TS.fill, borderWidth: 0 },
  /** Floating over a map or a cover. */
  glass: { backgroundColor: TS.glass, borderColor: TS.line, borderWidth: 1, boxShadow: TS_GLASS_SHADOW },
} as const

type TsRoundButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  /** The icon colour; white on `dark`, the text colour otherwise. */
  color?: string
  icon: TsPathName
  /** What the button does, for screen readers: it has no text. */
  label: string
  /** 44 dp by default. A 40 dp one gets a hit slop that keeps the 44 dp target. */
  size?: number
  tone?: keyof typeof TONES
}

/** A round icon button: glass over a map, a soft fill on the page, or dark glass over the camera. It shrinks a little while pressed. */
export function TsRoundButton({
  color,
  disabled,
  icon,
  label,
  size = 44,
  tone = 'glass',
  ...props
}: TsRoundButtonProps) {
  return (
    <TsPressScale
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={Math.max(0, (44 - size) / 2)}
      style={[
        {
          alignItems: 'center',
          borderRadius: size / 2,
          height: size,
          justifyContent: 'center',
          opacity: disabled ? 0.4 : 1,
          width: size,
        },
        TONES[tone],
      ]}
      {...props}
    >
      <TsLineIcon color={color ?? (tone === 'dark' ? TS.surface : TS.text)} name={icon} size={size / 2} />
    </TsPressScale>
  )
}
