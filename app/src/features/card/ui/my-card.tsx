import type { Card } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { badgeLabel, isEmptyCard } from '@/features/card/util/card-view'
import { shareMessage } from '@/features/card/util/share-message'
import { cardShareText } from '@/features/card/util/share-text'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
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
            {data.narrativeDna.length > 0 ? (
              <View accessibilityLabel="Narrative DNA" className="gap-2" style={{ marginTop: 4 }}>
                <PixelText variant="label">NARRATIVE DNA</PixelText>
                {data.narrativeDna.map((s) => (
                  <View
                    accessibilityLabel={`${s.category} ${Math.round(s.pct)} percent`}
                    accessible
                    className="gap-1"
                    key={s.category}
                  >
                    <View className="flex-row justify-between">
                      <PixelText variant="small">{s.category}</PixelText>
                      <PixelText variant="small">{`${Math.round(s.pct)}%`}</PixelText>
                    </View>
                    <View style={{ backgroundColor: PX.edge, height: 8 }}>
                      <View
                        style={{
                          backgroundColor: PX.amber,
                          height: 8,
                          width: `${Math.max(0, Math.min(100, s.pct))}%`,
                        }}
                      />
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            {data.badges.length > 0 ? (
              <View className="gap-2" style={{ marginTop: 4 }}>
                <PixelText variant="label">BADGES</PixelText>
                {data.badges.map((b) => (
                  <View className="flex-row items-center gap-2" key={b.id}>
                    <PixelChip label={badgeLabel(b.id).toUpperCase()} tone="violet" />
                    <PixelText variant="small">
                      {new Date(b.earnedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                    </PixelText>
                  </View>
                ))}
              </View>
            ) : null}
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
