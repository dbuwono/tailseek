import { useRouter } from 'expo-router'
import { useCallback, useState, type ReactNode } from 'react'
import { Linking, Pressable, StyleSheet, View } from 'react-native'
import Animated, { FadeInDown, LinearTransition, ReduceMotion, ZoomIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useLocationFix } from '@/features/discover/data-access/use-location-fix'
import { useMapRooms, usePublishFix, useSharedFix } from '@/features/discover/data-access/use-public-rooms'
import { useIrlIndex } from '@/features/discover/data-access/use-irl-index'
import { useTopTokens } from '@/features/discover/data-access/use-top-tokens'
import { DiscoverMap } from '@/features/discover/ui/discover-map'
import { NearestPeek } from '@/features/discover/ui/nearest-peek'
import { PlaceSearch } from '@/features/discover/ui/place-search'
import { PRESET_SHEET_HEIGHT, PresetSheet } from '@/features/discover/ui/preset-sheet'
import { RoomSheet, roomSheetHeight } from '@/features/discover/ui/room-sheet'
import { TokenRooms } from '@/features/discover/ui/token-rooms'
import { UNKNOWN_ACCURACY_M } from '@/features/discover/util/fix-accuracy'
import { MAP } from '@/features/discover/util/light-style'
import { indexPill } from '@/features/discover/util/irl-index'
import type { Bbox } from '@/features/discover/util/map-bbox'
import type { Place } from '@/features/discover/util/parse-places'
import { pickRoom } from '@/features/discover/util/pick-room'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsBlip } from '@/features/ui/ui/ts-blip'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { useTsConfirm } from '@/features/ui/ui/ts-confirm'
import { TsLineIcon } from '@/features/ui/ui/ts-line-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsRoundButton } from '@/features/ui/ui/ts-round-button'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GLASS_SHADOW, TS_GUTTER } from '@/features/ui/util/ts-colors'

const HEADER = 12 + 36 + 12 + 34 + 8 + 34
const PANEL = 190
const PANEL_GAP = 16
const SPRING = LinearTransition.springify().damping(18).stiffness(220).reduceMotion(ReduceMotion.System)

function Pill({ children, dot }: { children: ReactNode; dot?: boolean }) {
  return (
    <View
      style={{
        alignItems: 'center',
        alignSelf: 'flex-start',
        backgroundColor: TS.glass,
        borderColor: TS.line,
        borderRadius: 17,
        borderWidth: 1,
        boxShadow: TS_GLASS_SHADOW,
        flexDirection: 'row',
        gap: 8,
        height: 34,
        paddingHorizontal: 14,
      }}
    >
      {dot ? <TsBlip /> : null}
      {children}
    </View>
  )
}

function IndexPill({
  logo,
  on,
  onIndex,
  onToggle,
  symbol,
}: {
  logo?: string | null
  on: boolean
  onIndex: () => void
  onToggle: () => void
  symbol: string
}) {
  const slop = { bottom: 5, top: 5 }
  const segment = { alignItems: 'center', height: 34, justifyContent: 'center', width: 44 } as const
  return (
    <Animated.View
      layout={SPRING}
      style={{
        alignItems: 'center',
        alignSelf: 'flex-start',
        backgroundColor: on ? TS.primary : TS.glass,
        borderColor: on ? TS.primary : TS.line,
        borderRadius: 17,
        borderWidth: 1,
        boxShadow: TS_GLASS_SHADOW,
        flexDirection: 'row',
        height: 34,
      }}
    >
      <TsPressScale
        accessibilityHint={`Shows only the rooms with ${symbol} on top`}
        accessibilityLabel={indexPill(symbol)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        hitSlop={slop}
        onPress={() => {
          tapSelection()
          onToggle()
        }}
        style={{ alignItems: 'center', flexDirection: 'row', gap: 8, height: 34, paddingLeft: 14, paddingRight: 10 }}
      >
        <TsTokenLogo size={20} symbol={symbol} uri={logo} />
        <PillText on={on}>{indexPill(symbol)}</PillText>
      </TsPressScale>
      {on ? (
        <Animated.View entering={ZoomIn.springify().damping(18).stiffness(220).reduceMotion(ReduceMotion.System)}>
          <TsPressScale
            accessibilityLabel="Clear the filter"
            accessibilityRole="button"
            hitSlop={slop}
            onPress={() => {
              tapLight()
              onToggle()
            }}
            scale={0.9}
            style={{ ...segment, marginLeft: -10 }}
          >
            <TsIcon color={TS.surface} name="close" size={14} strokeWidth={2.2} />
          </TsPressScale>
        </Animated.View>
      ) : null}
      <View style={{ backgroundColor: on ? 'rgba(255,255,255,0.24)' : TS.line, height: 18, width: 1 }} />
      <TsPressScale
        accessibilityHint="Opens the IRL Index"
        accessibilityLabel="IRL Index"
        accessibilityRole="button"
        hitSlop={slop}
        onPress={() => {
          tapLight()
          onIndex()
        }}
        scale={0.9}
        style={segment}
      >
        <TsIcon color={on ? TS.surface : TS.text3} name="chevron" size={16} strokeWidth={2} />
      </TsPressScale>
    </Animated.View>
  )
}

function PillText({ children, on }: { children: string; on?: boolean }) {
  return (
    <TsText
      className={on ? 'font-inter-semibold text-ts-surface' : 'font-inter-semibold'}
      numberOfLines={1}
      style={{ fontSize: 14, lineHeight: 20 }}
    >
      {children}
    </TsText>
  )
}

export function DiscoverFeature() {
  const insets = useSafeAreaInsets()
  const tabBarSpace = useTabBarSpace()
  const router = useRouter()
  const loc = useLocationFix()
  const [bbox, setBbox] = useState<Bbox | null>(null)
  const rooms = useMapRooms(bbox)
  const index = useIrlIndex()
  // Use the rolling ranking when the current week has no data.
  const top = useTopTokens(index.isError || (index.isSuccess && index.data.tokens.length === 0))
  const topToken = index.data?.tokens[0] ?? top.data?.tokens[0]
  const [openId, setOpenId] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [joinBusy, setJoinBusy] = useState(false)
  const [recenter, setRecenter] = useState(0)
  const [mapOffline, setMapOffline] = useState(false)
  const [filtered, setFiltered] = useState(false)
  const [panelHeight, setPanelHeight] = useState<number | null>(null)
  const [searching, setSearching] = useState(false)
  const [place, setPlace] = useState<Place | null>(null)
  const [confirm, confirmSheet] = useTsConfirm()
  const showCredits = () =>
    void confirm({
      action: 'OSM licence',
      body: '© OpenStreetMap contributors · © OpenMapTiles · OpenFreeMap · MapLibre',
      cancel: 'OK',
      title: 'Map credits',
    }).then((ok) => {
      if (ok) void Linking.openURL('https://www.openstreetmap.org/copyright')
    })

  usePublishFix(loc.fix, loc.accuracyM, loc.at)
  const shared = useSharedFix()
  const live = loc.status === 'ready' ? shared : null
  const fix = live?.fix ?? loc.fix
  const accuracyM = live?.accuracyM ?? loc.accuracyM
  const list = rooms.data?.rooms ?? []
  const picked = fix ? pickRoom(list, fix, accuracyM ?? UNKNOWN_ACCURACY_M) : null
  const insideIds = new Set(picked?.inside.map((r) => r.id))
  const distances = new Map(picked?.ranked.map((r) => [r.room.id, r.distanceM]))

  const open = list.find((r) => r.id === openId) ?? null
  const nearest = picked?.ranked.find((r) => insideIds.has(r.room.id)) ?? picked?.ranked[0] ?? null
  const truncated = rooms.data?.truncated === true
  const focus = filtered && topToken?.symbol ? { mint: topToken.token, symbol: topToken.symbol } : null
  const focusRooms = focus
    ? (picked?.ranked.map((r) => r.room) ?? list).filter((r) => r.topToken?.mint === focus.mint)
    : []
  const liveLabel = `${list.length} ${list.length === 1 ? 'room' : 'rooms'} live`
  // Reuse room logos so missing price data does not leave the map filter without an image.
  const topLogo =
    topToken?.quote?.imageUrl ?? list.find((r) => r.topToken?.mint === topToken?.token)?.topToken?.imageUrl

  const select = (id: string) => {
    if (joinBusy) return
    setJoining(false)
    setOpenId(id)
  }
  const close = () => {
    if (joinBusy) return
    setOpenId(null)
    setJoining(false)
  }
  const watch = () => {
    if (openId) router.push(`/watch/${openId}`)
  }
  const allow = loc.ask
  // Bias results toward what is on screen; the snapped bbox keeps the exact position private.
  const near = bbox ? { lat: (bbox[1] + bbox[3]) / 2, lng: (bbox[0] + bbox[2]) / 2 } : null
  const closeSearch = useCallback(() => setSearching(false), [])
  const leavePlace = () => {
    tapLight()
    setPlace(null)
    setRecenter((n) => n + 1)
  }
  const noPermission = loc.status === 'needs' || loc.status === 'blocked'

  return (
    <TsScreen bottom={false} top={false}>
      <View style={StyleSheet.absoluteFill}>
        <DiscoverMap
          fix={fix ?? null}
          focus={focus}
          insideIds={insideIds}
          onBoundsChange={setBbox}
          onClose={close}
          onFailed={setMapOffline}
          onSelect={select}
          openId={openId}
          place={place}
          padding={{ bottom: (panelHeight ?? tabBarSpace + PANEL) + PANEL_GAP, top: insets.top + HEADER + 16 }}
          recenter={recenter}
          rooms={list}
          selected={picked?.nearest ?? null}
          sheetHeight={tabBarSpace + (joining ? PRESET_SHEET_HEIGHT : roomSheetHeight(open))}
          waitForFix={loc.status === 'asking' && !fix}
        />
      </View>

      <View
        pointerEvents="none"
        style={{
          backgroundImage: `linear-gradient(180deg, ${MAP.ground} 0%, ${MAP.ground}CC 40%, ${MAP.ground}00 100%)`,
          height: insets.top + HEADER + 24,
          left: 0,
          position: 'absolute',
          right: 0,
          top: 0,
        }}
      />
      <View
        pointerEvents="box-none"
        style={{ gap: 8, left: TS_GUTTER, position: 'absolute', right: 16, top: insets.top + 12 }}
      >
        {searching ? (
          <PlaceSearch
            near={near}
            onClose={closeSearch}
            onPick={(picked) => {
              setOpenId(null)
              setJoining(false)
              setPlace(picked)
              setSearching(false)
            }}
          />
        ) : (
          <>
            <View
              pointerEvents="box-none"
              style={{ alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' }}
            >
              <View pointerEvents="box-none" style={{ gap: 8 }}>
                <View pointerEvents="box-none" style={{ gap: 12 }}>
                  <View pointerEvents="none">
                    <TsText accessibilityRole="header" variant="title">
                      Discover
                    </TsText>
                  </View>
                  {rooms.isSuccess ? (
                    <TsPressScale
                      accessibilityHint="Opens the live rooms"
                      accessibilityLabel={liveLabel}
                      accessibilityRole="button"
                      onPress={() => {
                        tapSelection()
                        router.push('/rooms')
                      }}
                      style={{ alignSelf: 'flex-start' }}
                    >
                      <Pill dot>
                        <PillText>{liveLabel}</PillText>
                        <TsIcon color={TS.text3} name="chevron" size={16} strokeWidth={2} />
                      </Pill>
                    </TsPressScale>
                  ) : null}
                </View>
                {topToken?.symbol ? (
                  <IndexPill
                    logo={topLogo}
                    on={filtered}
                    onIndex={() => router.push('/index-week')}
                    onToggle={() => setFiltered((on) => !on)}
                    symbol={topToken.symbol}
                  />
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TsRoundButton
                    icon="search"
                    label="Search a city"
                    onPress={() => {
                      tapLight()
                      setSearching(true)
                    }}
                  />
                  <TsRoundButton
                    icon="plus"
                    label="Create a room"
                    onPress={() => {
                      tapLight()
                      router.push('/create')
                    }}
                  />
                </View>
                {/* Up here no sheet covers it: the map credit must show whenever the map does. */}
                <Pressable
                  accessibilityLabel="Map credits"
                  accessibilityRole="button"
                  hitSlop={{ bottom: 14, left: 12, right: 8, top: 10 }}
                  onPress={showCredits}
                  style={{
                    backgroundColor: TS.glass,
                    borderColor: TS.line,
                    borderRadius: 10,
                    borderWidth: 1,
                    height: 20,
                    justifyContent: 'center',
                    paddingHorizontal: 8,
                  }}
                >
                  <TsText className="font-inter-medium text-ts-text-2" style={{ fontSize: 10, lineHeight: 14 }}>
                    © OpenStreetMap
                  </TsText>
                </Pressable>
              </View>
            </View>
            {place ? (
              <Pill>
                <TsLineIcon color={TS.accent} name="pin" size={16} strokeWidth={2} />
                <PillText>{place.name}</PillText>
                <Pressable
                  accessibilityLabel={`Back from ${place.name}`}
                  accessibilityRole="button"
                  hitSlop={12}
                  onPress={leavePlace}
                  style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
                >
                  <TsLineIcon color={TS.text3} name="close" size={14} strokeWidth={2} />
                </Pressable>
              </Pill>
            ) : null}
            {truncated ? (
              <Pill>
                <PillText>Zoom in for more rooms</PillText>
              </Pill>
            ) : null}
            {loc.status === 'asking' ? (
              <Pill>
                <PillText>Finding you…</PillText>
              </Pill>
            ) : null}
            {loc.status === 'error' ? (
              <Pill>
                <PillText>{"Couldn't find you."}</PillText>
                <Pressable
                  accessibilityLabel="Retry"
                  accessibilityRole="button"
                  hitSlop={12}
                  onPress={loc.refresh}
                  style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
                >
                  <TsText className="font-inter-semibold text-ts-accent" style={{ fontSize: 14, lineHeight: 20 }}>
                    Retry
                  </TsText>
                </Pressable>
              </Pill>
            ) : null}
            {mapOffline ? (
              <Pill>
                <PillText>Map offline · Explore still works</PillText>
              </Pill>
            ) : null}
          </>
        )}
      </View>

      {open && joining ? (
        <PresetSheet
          key={open.id}
          onBusy={setJoinBusy}
          onClose={() => setJoining(false)}
          onJoined={() => {
            setJoining(false)
            setOpenId(null)
          }}
          room={open}
        />
      ) : open ? (
        <RoomSheet
          distanceM={distances.get(open.id) ?? null}
          inside={insideIds.has(open.id)}
          key={open.id}
          onAllowLocation={allow}
          onClose={() => setOpenId(null)}
          onJoin={() => setJoining(true)}
          onWatch={watch}
          room={open}
        />
      ) : (
        <View pointerEvents="box-none" style={{ bottom: 0, left: 0, position: 'absolute', right: 0 }}>
          <View
            pointerEvents="box-none"
            style={{ alignItems: 'flex-end', minHeight: 12, paddingBottom: 12, paddingHorizontal: 16 }}
          >
            {fix ? (
              <TsRoundButton
                color={TS.accent}
                icon="locate"
                label="Recenter"
                onPress={() => {
                  tapLight()
                  setPlace(null)
                  setRecenter((n) => n + 1)
                }}
              />
            ) : null}
          </View>
          {focus || noPermission || nearest ? (
            <Animated.View
              entering={FadeInDown.springify().damping(18).stiffness(220).reduceMotion(ReduceMotion.System)}
              layout={SPRING}
              onLayout={(e) => setPanelHeight(Math.round(e.nativeEvent.layout.height))}
              style={{
                backgroundColor: TS.surface,
                borderColor: TS.line,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                borderTopWidth: 1,
                boxShadow: '0 -4px 20px rgba(10,11,13,0.06)',
                paddingBottom: tabBarSpace,
              }}
            >
              <View style={{ height: 20 }} />
              {focus ? (
                <TokenRooms
                  distances={distances}
                  insideIds={insideIds}
                  logo={topLogo}
                  onJoin={(id) => {
                    setOpenId(id)
                    setJoining(true)
                  }}
                  onOpen={select}
                  rooms={focusRooms}
                  symbol={focus.symbol}
                />
              ) : nearest && !noPermission ? (
                <NearestPeek
                  distanceM={nearest.distanceM}
                  inside={insideIds.has(nearest.room.id)}
                  onJoin={() => {
                    setOpenId(nearest.room.id)
                    setJoining(true)
                  }}
                  onOpen={() => select(nearest.room.id)}
                  room={nearest.room}
                />
              ) : (
                <View style={{ gap: 12, paddingHorizontal: TS_GUTTER }}>
                  <TsText accessibilityRole="header" variant="heading">
                    See rooms around you
                  </TsText>
                  {loc.status === 'blocked' ? (
                    <TsText className="text-ts-text-2">Location is off. Turn it on in Settings.</TsText>
                  ) : null}
                  <TsButton
                    label={loc.status === 'blocked' ? 'Open settings' : 'Allow location'}
                    onPress={() => {
                      tapLight()
                      allow()
                    }}
                  />
                </View>
              )}
              <View
                style={{
                  alignItems: 'center',
                  flexDirection: 'row',
                  gap: 6,
                  paddingHorizontal: TS_GUTTER,
                  paddingTop: 12,
                }}
              >
                <TsLineIcon color={TS.text3} name="lock" size={14} />
                <TsText variant="meta">Your location is shared only when you join or create.</TsText>
              </View>
            </Animated.View>
          ) : (
            <View style={{ height: tabBarSpace }} />
          )}
        </View>
      )}
      {confirmSheet}
    </TsScreen>
  )
}
