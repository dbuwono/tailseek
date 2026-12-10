import type { Card } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { NarrativeDna } from '@/features/card/ui/card-details'
import { isEmptyCard } from '@/features/card/util/card-view'
import { Holding } from '@/features/holdings/ui/holding'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsDivider } from '@/features/ui/ui/ts-divider'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

type MyCardProps = { data: Card | undefined; isError: boolean; refetch: () => unknown }

/**
 * The "Your card" section of the Me tab: your holdings as rows with their tiers, then the Narrative DNA. It takes the
 * answer of `useMyCard`; the badges and the share button sit elsewhere on the page.
 */
export function MyCard({ data, isError, refetch }: MyCardProps) {
  const router = useRouter()
  const empty = !!data && isEmptyCard(data)
  const pending = !isError && (!data || data.metricsStatus === 'pending')
  return (
    <View>
      <TsSectionHeader secondary="what your room sees" title="Your card" />
      <View accessibilityLiveRegion="polite" style={{ gap: 12, paddingHorizontal: TS_GUTTER }}>
        {pending ? <TsText className="text-ts-text-2">Reading wallet…</TsText> : null}
        {isError && !data ? (
          <>
            <TsText className="text-ts-text-2">{"Couldn't load your card."}</TsText>
            <View style={{ alignSelf: 'flex-start' }}>
              <TsButton label="Retry" onPress={() => void refetch()} small variant="secondary" />
            </View>
          </>
        ) : null}
        {empty ? (
          <>
            <TsText className="text-ts-text-2">Nothing to show yet.</TsText>
            <View style={{ alignSelf: 'flex-start' }}>
              <TsButton
                label="See public rooms"
                onPress={() => router.navigate('/(explore)/explore')}
                small
                variant="secondary"
              />
            </View>
          </>
        ) : null}
      </View>
      {data && !empty ? (
        <>
          <View style={{ paddingHorizontal: TS_GUTTER }}>
            {data.holdings.map((h, i) => (
              <View key={h.token}>
                {i > 0 ? <TsDivider /> : null}
                <Holding h={h} quote={data.quotes.find((q) => q.token === h.token)} />
              </View>
            ))}
          </View>
          <NarrativeDna slices={data.narrativeDna} />
          {data.metricsStatus === 'partial' ? (
            <TsText style={{ paddingHorizontal: TS_GUTTER, paddingTop: 12 }} variant="meta">
              Some numbers still loading.
            </TsText>
          ) : null}
        </>
      ) : null}
    </View>
  )
}
