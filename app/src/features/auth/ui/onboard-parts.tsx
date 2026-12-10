import type { ReactNode } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Path, Rect } from 'react-native-svg'

import { TsButton } from '@/features/ui/ui/ts-button'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/** Line icons of the onboarding screens, on the 24 unit grid of `TsIcon`. Move them there when the kit is merged. */
const ICONS = {
  eyeOff: (
    <>
      <Path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 4l16 16" />
      <Circle cx={12} cy={12} r={2.5} />
    </>
  ),
  globe: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z" />
    </>
  ),
  lock: (
    <>
      <Rect height={9} rx={2} width={14} x={5} y={11} />
      <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  people: (
    <>
      <Circle cx={9} cy={8.5} r={3.5} />
      <Path d="M2.5 19.5c1-3.2 3.5-4.5 6.5-4.5s5.5 1.3 6.5 4.5M16 5.2a3.5 3.5 0 0 1 0 6.6M18.5 15.4c1.5.7 2.5 2 3 4.1" />
    </>
  ),
  shield: <Path d="M12 3l7 3v5.5c0 4.4-2.9 7.8-7 9.5-4.1-1.7-7-5.1-7-9.5V6zM9 12l2.2 2.2L15 10.4" />,
} as const

export type OnboardIconName = keyof typeof ICONS

export function OnboardIcon({
  color = TS.text,
  name,
  size = 22,
  strokeWidth = 1.75,
}: {
  color?: string
  name: OnboardIconName
  size?: number
  strokeWidth?: number
}) {
  return (
    <Svg
      fill="none"
      height={size}
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={strokeWidth}
      viewBox="0 0 24 24"
      width={size}
    >
      {ICONS[name]}
    </Svg>
  )
}

/** The bar of an onboarding step: back (when there is a step to go back to), then how far along you are (not for a single step). */
export function OnboardHeader({
  backDisabled,
  onBack,
  step,
  total,
}: {
  backDisabled?: boolean
  onBack?: () => void
  step: number
  total: number
}) {
  return (
    <View>
      <TsHeader
        backDisabled={backDisabled}
        onBack={onBack}
        right={
          total > 1 ? (
            <TsText
              accessibilityElementsHidden
              className="font-inter-medium"
              importantForAccessibility="no"
              style={{ textAlign: 'right', width: 40 }}
              variant="meta"
            >
              {`${step}/${total}`}
            </TsText>
          ) : undefined
        }
      />
      <View
        pointerEvents="none"
        style={{
          alignItems: 'center',
          bottom: 0,
          justifyContent: 'center',
          left: 0,
          position: 'absolute',
          right: 0,
          top: 0,
        }}
      >
        {total > 1 ? (
          <View accessibilityLabel={`Step ${step} of ${total}`} accessible style={{ flexDirection: 'row', gap: 6 }}>
            {Array.from({ length: total }, (_, i) => (
              <View
                key={i}
                style={{ backgroundColor: i < step ? TS.text : TS.fill2, borderRadius: 2, height: 4, width: 32 }}
              />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  )
}

/** The big title of a step with one grey line under it. */
export function OnboardTitle({ sub, title }: { sub: string; title: string }) {
  return (
    <View style={{ gap: 6 }}>
      <TsText accessibilityRole="header" variant="title">
        {title}
      </TsText>
      <TsText className="text-ts-text-2">{sub}</TsText>
    </View>
  )
}

/** A small grey label over a group ("In this wallet"). */
export function OnboardLabel({ children }: { children: string }) {
  return (
    <TsText className="font-inter-semibold" variant="meta">
      {children}
    </TsText>
  )
}

type Action = { disabled?: boolean; label: string; onPress: () => void }

/**
 * The bottom of a step: a problem if there is one, the one primary button, and at most one quiet text button under it.
 * The primary button gives a light tap.
 */
export function OnboardFooter({
  children,
  primary,
  secondary,
}: {
  /** Above the button: a `TsNotice`. */
  children?: ReactNode
  primary: Action
  secondary?: Action
}) {
  return (
    <View style={{ gap: 8, paddingBottom: secondary ? 8 : 16, paddingHorizontal: TS_GUTTER, paddingTop: 12 }}>
      {children}
      <TsButton
        disabled={primary.disabled}
        label={primary.label}
        onPress={() => {
          tapLight()
          primary.onPress()
        }}
      />
      {secondary ? (
        <TsPressScale
          accessibilityLabel={secondary.label}
          accessibilityRole="button"
          accessibilityState={{ disabled: !!secondary.disabled }}
          disabled={secondary.disabled}
          onPress={secondary.onPress}
          style={{ alignItems: 'center', height: 44, justifyContent: 'center', opacity: secondary.disabled ? 0.4 : 1 }}
        >
          <TsText className="font-inter-semibold">{secondary.label}</TsText>
        </TsPressScale>
      ) : null}
    </View>
  )
}
