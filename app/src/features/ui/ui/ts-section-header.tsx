import { TsText } from '@/features/ui/ui/ts-text'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

type TsSectionHeaderProps = {
  secondary?: string
  small?: boolean
  title: string
}

export function TsSectionHeader({ secondary, small, title }: TsSectionHeaderProps) {
  const pad = { paddingBottom: 8, paddingHorizontal: TS_GUTTER, paddingTop: 20 }
  if (small)
    return (
      <TsText
        accessibilityRole="header"
        className="font-inter-semibold"
        style={[pad, { lineHeight: 16 }]}
        variant="meta"
      >
        {title}
      </TsText>
    )
  return (
    <TsText accessibilityRole="header" style={pad} variant="heading">
      {title}
      {secondary ? <TsText className="text-ts-text-2" variant="heading">{` / ${secondary}`}</TsText> : null}
    </TsText>
  )
}
