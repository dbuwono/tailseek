import { TsText } from '@/features/ui/ui/ts-text'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

type TsSectionHeaderProps = {
  /** The second tone: "Wed" gives "Yesterday / Wed", with the slash and the word in grey. */
  secondary?: string
  /** The quiet 13 dp grey label over a group of rows (Settings: "Privacy"), in place of the 22 dp heading. */
  small?: boolean
  title: string
}

/**
 * The heading over a section of a list, at the page gutter: 22 dp and two-tone ("Yesterday" in the text colour, then
 * " / Wed" in grey), or the small grey label of a settings group.
 */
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
