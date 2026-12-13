import { useEffect, useState } from 'react'
import { BackHandler, Keyboard, Pressable, TextInput, View } from 'react-native'
import Animated, { FadeIn, FadeInDown, LinearTransition, ReduceMotion } from 'react-native-reanimated'

import { usePlaceSearch } from '@/features/discover/data-access/use-place-search'
import type { Place } from '@/features/discover/util/parse-places'
import { TsLineIcon } from '@/features/ui/ui/ts-line-icon'
import { TsRoundButton } from '@/features/ui/ui/ts-round-button'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GLASS_SHADOW } from '@/features/ui/util/ts-colors'

const ENTER = FadeInDown.springify().damping(18).stiffness(220).reduceMotion(ReduceMotion.System)
const LAYOUT = LinearTransition.springify().damping(18).stiffness(220).reduceMotion(ReduceMotion.System)

type Props = { near: { lat: number; lng: number } | null; onClose: () => void; onPick: (place: Place) => void }

/** Search any city and fly the map there, like a maps app, so rooms elsewhere can be browsed before a trip. */
export function PlaceSearch({ near, onClose, onPick }: Props) {
  const [query, setQuery] = useState('')
  const search = usePlaceSearch(query, near)
  const places = search.data ?? []
  const typed = query.trim().length >= 2

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose()
      return true
    })
    return () => sub.remove()
  }, [onClose])

  const pick = (place: Place) => {
    tapSelection()
    Keyboard.dismiss()
    onPick(place)
  }
  const status = search.isError
    ? "Couldn't search right now. Check your connection."
    : search.isFetching || !search.settled
      ? 'Searching…'
      : 'No place by that name.'

  return (
    <Animated.View entering={ENTER} layout={LAYOUT} style={{ gap: 8 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: TS.surface,
            borderColor: TS.line,
            borderRadius: 22,
            borderWidth: 1,
            boxShadow: TS_GLASS_SHADOW,
            flex: 1,
            flexDirection: 'row',
            gap: 10,
            height: 44,
            paddingLeft: 14,
            paddingRight: 6,
          }}
        >
          <TsLineIcon color={TS.text3} name="search" size={18} />
          <TextInput
            accessibilityLabel="Search a city"
            autoCapitalize="words"
            autoCorrect={false}
            autoFocus
            className="font-inter text-[16px] text-ts-text"
            cursorColor={TS.accent}
            onChangeText={setQuery}
            onSubmitEditing={() => {
              if (places[0]) pick(places[0])
            }}
            placeholder="Search a city"
            placeholderTextColor={TS.text3}
            returnKeyType="search"
            selectionColor={TS.accentSoft}
            style={{ flex: 1, height: 44, paddingVertical: 0 }}
            value={query}
          />
          {query ? (
            <Pressable
              accessibilityLabel="Clear"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                tapLight()
                setQuery('')
              }}
              style={({ pressed }) => ({
                alignItems: 'center',
                backgroundColor: TS.fill,
                borderRadius: 14,
                height: 28,
                justifyContent: 'center',
                opacity: pressed ? 0.6 : 1,
                width: 28,
              })}
            >
              <TsLineIcon color={TS.text2} name="close" size={14} strokeWidth={2} />
            </Pressable>
          ) : null}
        </View>
        <TsRoundButton
          icon="close"
          label="Close search"
          onPress={() => {
            tapLight()
            Keyboard.dismiss()
            onClose()
          }}
        />
      </View>

      {typed ? (
        <Animated.View
          entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)}
          layout={LAYOUT}
          style={{
            backgroundColor: TS.surface,
            borderColor: TS.line,
            borderRadius: 20,
            borderWidth: 1,
            boxShadow: TS_GLASS_SHADOW,
            overflow: 'hidden',
          }}
        >
          {places.length > 0 ? (
            places.map((place, i) => (
              <Pressable
                accessibilityLabel={place.detail ? `${place.name}, ${place.detail}` : place.name}
                accessibilityRole="button"
                key={place.id}
                onPress={() => pick(place)}
                style={({ pressed }) => ({
                  alignItems: 'center',
                  backgroundColor: pressed ? TS.fill : TS.surface,
                  borderColor: TS.line,
                  borderTopWidth: i === 0 ? 0 : 1,
                  flexDirection: 'row',
                  gap: 12,
                  minHeight: 56,
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                })}
              >
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: TS.accentSoft,
                    borderRadius: 16,
                    height: 32,
                    justifyContent: 'center',
                    width: 32,
                  }}
                >
                  <TsLineIcon color={TS.accent} name="pin" size={16} strokeWidth={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <TsText className="font-inter-semibold" numberOfLines={1}>
                    {place.name}
                  </TsText>
                  {place.detail ? (
                    <TsText numberOfLines={1} variant="meta">
                      {place.detail}
                    </TsText>
                  ) : null}
                </View>
              </Pressable>
            ))
          ) : (
            <View style={{ minHeight: 56, justifyContent: 'center', paddingHorizontal: 16 }}>
              <TsText accessibilityLiveRegion="polite" className="text-ts-text-2">
                {status}
              </TsText>
            </View>
          )}
        </Animated.View>
      ) : null}
    </Animated.View>
  )
}
