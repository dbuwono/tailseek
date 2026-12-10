import { cn } from 'heroui-native/utils'
import { Text, type TextProps } from 'react-native'

const variants = {
  body: 'font-inter text-[15px] leading-[22px] text-ts-text',
  heading: 'font-inter-semibold text-[22px] leading-7 tracking-[-0.22px] text-ts-text',
  label: 'font-inter-semibold text-[11px] leading-[14px] tracking-[0.66px] uppercase text-ts-text-2',
  meta: 'font-inter text-[13px] leading-[18px] text-ts-text-2',
  price: 'font-inter-semibold text-[16px] leading-5 text-ts-text',
  rowTitle: 'font-inter-semibold text-[16px] leading-5 text-ts-text',
  title: 'font-inter-semibold text-[30px] leading-9 tracking-[-0.6px] text-ts-text',
} as const

export type TsTextVariant = keyof typeof variants

/** Inter has no weight axis here: each weight is its own font file, so weight comes from the font class, never bold. */
const BASE = { fontVariant: ['tabular-nums'], includeFontPadding: false } as const

/** Text in one of the roles of the v3 light look, in Inter with tabular numbers. */
export function TsText({ className, style, variant = 'body', ...props }: TextProps & { variant?: TsTextVariant }) {
  return <Text className={cn(variants[variant], className)} style={[BASE, style]} {...props} />
}

/** A section heading in two tones: "Yesterday" in the text colour, then " / Wed" in grey. */
export function TsHeading({ primary, secondary, ...props }: TextProps & { primary: string; secondary?: string }) {
  return (
    <TsText accessibilityRole="header" variant="heading" {...props}>
      {primary}
      {secondary ? <TsText className="text-ts-text-2" variant="heading">{` / ${secondary}`}</TsText> : null}
    </TsText>
  )
}
