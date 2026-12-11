import type { Card } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useEffect } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { NarrativeDna } from '@/features/card/ui/card-details'
import { isEmptyCard } from '@/features/card/util/card-view'
import { Holding } from '@/features/holdings/ui/holding'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsDivider } from '@/features/ui/ui/ts-divider'
import { TsEmptyLine } from '@/features/ui/ui/ts-empty-line'
import { TsLineIcon } from '@/features/ui/ui/ts-line-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

// The section already sits at the gutter.
const FLUSH = { paddingHorizontal: 0 } as const

type MyCardProps = {
  data: Card | undefined
  isError: boolean
  onRefresh: () => void
  refetch: () => unknown
  refreshing: boolean
}

/** The quiet refresh icon by the heading. It turns while the wallet is read again, and stands still with Reduce Motion. */
function RefreshButton({ onPress, refreshing }: { onPress: () => void; refreshing: boolean }) {
  const reduce = useReducedMotion()
  const turn = useSharedValue(0)
  useEffect(() => {
    if (!refreshing || reduce) return
    turn.set(0)
    turn.set(withRepeat(withTiming(360, { duration: 800, easing: Easing.linear }), -1))
    return () => {
      cancelAnimation(turn)
      turn.set(withTiming(0, { duration: 160 }))
    }
  }, [reduce, refreshing, turn])
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }))
  return (
    <TsPressScale
      accessibilityLabel="Refresh wallet"
      accessibilityRole="button"
      accessibilityState={{ busy: refreshing, disabled: refreshing }}
      disabled={refreshing}
      hitSlop={10}
      onPress={() => {
        tapLight()
        onPress()
      }}
      style={{ marginRight: TS_GUTTER - 6, marginTop: 12, opacity: refreshing && reduce ? 0.5 : 1, padding: 6 }}
    >
      <Animated.View style={spin}>
        <TsLineIcon color={TS.text2} name="refresh" size={18} />
      </Animated.View>
    </TsPressScale>
  )
}

/**
 * The "Your card" section of the Me tab: your holdings as rows with their tiers, then the Narrative DNA. It takes the
 * answer of `useMyCard`; the badges and the share button sit elsewhere on the page. The icon by the heading reads the
 * wallet again.
 */
export function MyCard({ data, isError, onRefresh, refetch, refreshing }: MyCardProps) {
  const router = useRouter()
  const empty = !!data && isEmptyCard(data)
  const pending = !isError && (!data || data.metricsStatus === 'pending')
  return (
    <View>
      <View style={{ alignItems: 'center', flexDirection: 'row' }}>
        <View style={{ flex: 1 }}>
          <TsSectionHeader secondary="room view" title="Your card" />
        </View>
        <RefreshButton onPress={onRefresh} refreshing={refreshing} />
      </View>
      <View accessibilityLiveRegion="polite" style={{ gap: 12, paddingHorizontal: TS_GUTTER }}>
        {pending && !data?.holdings.length ? <TsEmptyLine style={FLUSH} text="Reading wallet…" /> : null}
        {isError && !data ? (
          <>
            <TsEmptyLine style={FLUSH} text="Couldn't load your card." />
            <View style={{ alignSelf: 'flex-start' }}>
              <TsButton label="Retry" onPress={() => void refetch()} small variant="secondary" />
            </View>
          </>
        ) : null}
        {empty ? (
          <>
            <TsEmptyLine style={FLUSH} text="Nothing to show yet." />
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
