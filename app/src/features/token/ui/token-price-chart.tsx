import { CHART_RANGES, type ChartRange, type TokenQuote } from '@tailseek/sdk'
import { useEffect, useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'

import { formatPrice, quoteTone } from '@/features/holdings/util/quote'
import { useTokenChart } from '@/features/token/data-access/use-token-market'
import { TokenSource } from '@/features/token/ui/token-source'
import {
  areaPath,
  CHART_RANGE_LABELS,
  chartXY,
  linePath,
  nearestIndex,
  scrubDate,
  seriesChangePct,
} from '@/features/token/util/chart'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsChip } from '@/features/ui/ui/ts-chip'
import { TsBone, TsSkeleton } from '@/features/ui/ui/ts-skeleton'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const HEIGHT = 176
const DOT = 12
const LABEL_WIDTH = 168
const TICKS = 30
const TONE = { coral: TS.down, green: TS.up, plain: TS.text2 } as const
const SOURCES = { coingecko: 'Price from CoinGecko', geckoterminal: 'Pool price from GeckoTerminal, by CoinGecko' }

/** The SVG is built once per series: a scrub moves plain views over it and never redraws it. */
export function TokenPriceChart({ mint, quote }: { mint: string; quote: TokenQuote | null }) {
  const [range, setRange] = useState<ChartRange>('24h')
  const [width, setWidth] = useState(0)
  const [at, setAt] = useState<number | null>(null)
  const chart = useTokenChart(mint, range)
  const points = useMemo(() => chart.data?.points ?? [], [chart.data])
  const shown = chart.data?.range ?? range
  const { xs, ys } = useMemo(() => chartXY(points, width, HEIGHT, DOT), [points, width])
  const color = TONE[quoteTone(seriesChangePct(points))]

  const drawing = useMemo(() => {
    if (points.length < 2 || width === 0) return null
    const line = linePath(xs, ys)
    return (
      <Svg height={HEIGHT} width={width}>
        <Defs>
          <LinearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0.2} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={areaPath(line, xs, HEIGHT)} fill="url(#fill)" />
        <Path d={line} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
      </Svg>
    )
  }, [color, points.length, width, xs, ys])

  const scrub = useMemo(() => {
    const move = (x: number) => setAt(nearestIndex(xs, x))
    return (
      Gesture.Pan()
        // On the JS thread: the label is React text, and one small view moves per point.
        .runOnJS(true)
        // A hold first, so a swipe over the chart still scrolls the page.
        .activateAfterLongPress(120)
        .onStart((e) => move(e.x))
        .onUpdate((e) => move(e.x))
        .onFinalize(() => setAt(null))
    )
  }, [xs])

  const held = at !== null && at >= 0 && at < points.length ? at : null
  // One tick per group of points: one per point would buzz.
  const tick = held === null ? null : Math.floor(held / Math.max(1, Math.round(points.length / TICKS)))
  useEffect(() => {
    if (tick !== null) tapSelection()
  }, [tick])
  const last = points.at(-1)?.[1]
  const priceUsd = held !== null ? points[held][1] : (quote?.priceUsd ?? last ?? null)
  const seriesPct = seriesChangePct(points, held ?? undefined)
  const changePct = seriesPct ?? quote?.change24hPct ?? null
  const [whole, decimals] = priceUsd != null ? formatPrice(priceUsd).split('.') : []
  const when =
    held !== null ? scrubDate(points[held][0], shown) : seriesPct !== null ? CHART_RANGE_LABELS[shown] : '24H'
  const labelLeft = held !== null ? Math.min(Math.max(xs[held] - LABEL_WIDTH / 2, 0), width - LABEL_WIDTH) : 0

  return (
    <View>
      {priceUsd != null || changePct != null ? (
        <View
          style={{
            alignItems: 'baseline',
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 10,
            paddingHorizontal: TS_GUTTER,
          }}
        >
          {whole ? (
            <TsText
              adjustsFontSizeToFit
              className="font-display-extrabold"
              numberOfLines={1}
              style={{
                flexShrink: 1,
                fontSize: 40,
                fontVariant: ['tabular-nums'],
                letterSpacing: -1.4,
                lineHeight: 44,
              }}
            >
              {whole}
              {/* A plain nested Text keeps the size and weight; only the colour dims. */}
              {decimals ? <Text style={{ color: TS.text2 }}>{`.${decimals}`}</Text> : null}
            </TsText>
          ) : null}
          {changePct != null ? <TsChange pct={changePct} /> : null}
          {changePct != null ? <TsText variant="meta">{when}</TsText> : null}
        </View>
      ) : null}
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: HEIGHT, justifyContent: 'center', marginTop: 12 }}
      >
        {chart.isPending ? (
          <TsSkeleton label="Loading chart" style={{ paddingHorizontal: TS_GUTTER }}>
            <TsBone height={HEIGHT - 2 * DOT} radius={16} width="100%" />
          </TsSkeleton>
        ) : chart.isError && !drawing ? (
          <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 12 }}>
            <TsText className="text-ts-text-2">Chart didn&apos;t load.</TsText>
            <TsButton
              label="Retry"
              onPress={() => {
                tapLight()
                void chart.refetch()
              }}
              small
              variant="secondary"
            />
          </View>
        ) : !drawing ? (
          <TsText className="text-center text-ts-text-2">No price history yet.</TsText>
        ) : (
          <GestureDetector gesture={scrub}>
            <View
              accessibilityHint="Press, hold and drag to read a price"
              accessibilityLabel={`Price chart, ${CHART_RANGE_LABELS[shown]}`}
              accessibilityRole="image"
              style={{ height: HEIGHT, opacity: chart.isPlaceholderData ? 0.35 : 1 }}
            >
              <Animated.View entering={FadeIn.duration(240).reduceMotion(ReduceMotion.System)} key={shown}>
                {drawing}
              </Animated.View>
              {held !== null ? (
                <View pointerEvents="none" style={{ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }}>
                  <View
                    style={{
                      backgroundColor: TS.text3,
                      bottom: 0,
                      position: 'absolute',
                      top: 0,
                      transform: [{ translateX: xs[held] - 0.5 }],
                      width: 1,
                    }}
                  />
                  <View
                    style={{
                      backgroundColor: color,
                      borderColor: TS.surface,
                      borderRadius: DOT / 2,
                      borderWidth: 2,
                      height: DOT,
                      position: 'absolute',
                      transform: [{ translateX: xs[held] - DOT / 2 }, { translateY: ys[held] - DOT / 2 }],
                      width: DOT,
                    }}
                  />
                  <View
                    style={{
                      alignItems: 'center',
                      position: 'absolute',
                      top: -8,
                      transform: [{ translateX: labelLeft }],
                      width: LABEL_WIDTH,
                    }}
                  >
                    <View
                      style={{
                        backgroundColor: TS.primary,
                        borderRadius: 10,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                      }}
                    >
                      <TsText
                        className="font-inter-semibold text-ts-surface"
                        numberOfLines={1}
                        style={{ fontSize: 12, fontVariant: ['tabular-nums'], lineHeight: 16 }}
                      >
                        {`${formatPrice(points[held][1])} · ${scrubDate(points[held][0], shown)}`}
                      </TsText>
                    </View>
                  </View>
                </View>
              ) : null}
            </View>
          </GestureDetector>
        )}
      </View>
      <View
        accessibilityRole="tablist"
        style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', paddingTop: 12 }}
      >
        {CHART_RANGES.map((option) => (
          <TsChip
            active={option === range}
            key={option}
            label={CHART_RANGE_LABELS[option]}
            onPress={() => {
              setAt(null)
              setRange(option)
            }}
          />
        ))}
      </View>
      {drawing && chart.data?.source ? <TokenSource text={SOURCES[chart.data.source]} /> : null}
    </View>
  )
}
