import type { Badge, NarrativeSlice } from '@tailseek/sdk'
import { View } from 'react-native'

import { badgeIcon, badgeLabel } from '@/features/card/util/card-view'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/** One colour per slice, strongest first, each clear on the page ground; the last one repeats for a long tail. */
const DNA_COLORS = [TS.text, TS.accent, TS.text3, TS.accentOn, TS.gold, TS.bronze] as const
const dnaColor = (i: number) => DNA_COLORS[Math.min(i, DNA_COLORS.length - 1)]

/** The Narrative DNA of a card: one bar split by category, with a legend under it. Nothing shows with no slice. */
export function NarrativeDna({ slices }: { slices: readonly NarrativeSlice[] }) {
  if (slices.length === 0) return null
  return (
    <View accessibilityLabel="Narrative DNA" style={{ paddingHorizontal: TS_GUTTER, paddingTop: 20 }}>
      <TsText className="font-inter-semibold" style={{ lineHeight: 20 }}>
        Narrative DNA
      </TsText>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ borderRadius: 4, flexDirection: 'row', gap: 2, height: 8, marginTop: 12, overflow: 'hidden' }}
      >
        {slices.map((s, i) => (
          <View key={s.category} style={{ backgroundColor: dnaColor(i), flex: Math.max(0, Math.min(100, s.pct)) }} />
        ))}
      </View>
      <View style={{ columnGap: 16, flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, rowGap: 4 }}>
        {slices.map((s, i) => (
          <View
            accessibilityLabel={`${s.category} ${Math.round(s.pct)} percent`}
            accessible
            key={s.category}
            style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}
          >
            <View style={{ backgroundColor: dnaColor(i), borderRadius: 4, height: 8, width: 8 }} />
            <TsText className="text-ts-text" variant="meta">
              {s.category} <TsText variant="meta">{`${Math.round(s.pct)}%`}</TsText>
            </TsText>
          </View>
        ))}
      </View>
    </View>
  )
}

/** The badges of a card as jade pills with a line icon. A screen reader also hears the day each was earned. */
export function Badges({ badges }: { badges: readonly Badge[] }) {
  if (badges.length === 0) return null
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: TS_GUTTER }}>
      {badges.map((b) => (
        <View
          accessibilityLabel={`${badgeLabel(b.id)}, earned ${new Date(b.earnedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}`}
          accessible
          key={b.id}
          style={{
            alignItems: 'center',
            backgroundColor: TS.accentSoft,
            borderRadius: 17,
            flexDirection: 'row',
            gap: 6,
            height: 34,
            paddingLeft: 10,
            paddingRight: 14,
          }}
        >
          <TsIcon color={TS.accent} name={badgeIcon(b.id)} size={18} />
          <TsText className="font-inter-medium" style={{ fontSize: 14, lineHeight: 20 }}>
            {badgeLabel(b.id)}
          </TsText>
        </View>
      ))}
    </View>
  )
}
