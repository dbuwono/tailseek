import type { Card } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { Badges, NarrativeDna } from '@/features/card/ui/card-details'
import { isEmptyCard } from '@/features/card/util/card-view'
import { shareMessage } from '@/features/card/util/share-message'
import { cardShareText } from '@/features/card/util/share-text'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { Holding } from '@/features/holdings/ui/holding'

const POLL_MS = 10_000

/** The Your card panel of the Me tab: holdings with tiers, Narrative DNA bars and badges. */
export function MyCard() {
  const { authFetch, session } = useSession()
  const router = useRouter()
  const { data, isError, refetch } = useQuery({
    enabled: !!session,
    queryFn: () => authFetch<Card>('/me/card'),
    queryKey: ['card', session?.address],
    refetchInterval: (q) => (q.state.data?.metricsStatus === 'pending' ? POLL_MS : false),
    retry: false,
  })
  const empty = !!data && isEmptyCard(data)
  const pending = !isError && (!data || data.metricsStatus === 'pending')
  const shown = !!data && !empty
  return (
    <PixelPanel>
      <View className="gap-3 p-3">
        <View className="flex-row items-center gap-3">
          <View className="flex-1 gap-1">
            <PixelText variant="label">YOUR CARD</PixelText>
            <PixelText variant="small">What people in your room see.</PixelText>
          </View>
          {shown && data.holdings.length > 0 ? (
            <PixelButton
              accessibilityLabel="Share my card"
              label="SHARE"
              onPress={() => void shareMessage(cardShareText(data))}
              size="sm"
              variant="secondary"
            />
          ) : null}
        </View>
        {pending ? <PixelText>Reading wallet…</PixelText> : null}
        {isError && !data ? (
          <>
            <PixelText>{"Couldn't load your card."}</PixelText>
            <PixelButton label="RETRY" onPress={() => void refetch()} variant="secondary" />
          </>
        ) : null}
        {empty ? (
          <>
            <PixelText>Nothing to show yet.</PixelText>
            <PixelButton
              label="SEE PUBLIC ROOMS"
              onPress={() => router.navigate('/(explore)/explore')}
              variant="secondary"
            />
          </>
        ) : null}
        {shown ? (
          <>
            {data.holdings.map((h) => (
              <Holding h={h} key={h.token} />
            ))}
            <NarrativeDna slices={data.narrativeDna} />
            <Badges badges={data.badges} />
            {data.metricsStatus === 'partial' ? (
              <PixelText variant="small">Some numbers still loading.</PixelText>
            ) : null}
            <CoingeckoAttribution />
          </>
        ) : null}
      </View>
    </PixelPanel>
  )
}
