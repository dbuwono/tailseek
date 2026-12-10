import { type ReactNode, useCallback, useState } from 'react'
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { avatarLook } from '@/features/ui/util/avatar-look'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const AVATAR = 76
const HIGHLIGHT = 'radial-gradient(circle at 18% 0%, rgba(255,255,255,0.35) 0%, rgba(255,255,255,0) 55%)'

/** A 36 dp round white button that sits on a cover band or a tinted top (Back, Settings, Share). 44 dp to tap. */
export function CoverButton({
  accessibilityLabel,
  children,
  onPress,
}: {
  accessibilityLabel: string
  children: ReactNode
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => ({
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.85)',
        borderColor: TS.line,
        borderRadius: 18,
        borderWidth: 1,
        height: 36,
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
        width: 36,
      })}
    >
      {children}
    </Pressable>
  )
}

/**
 * A page ground behind the status bar once the cover band has scrolled away, so content never runs under the clock.
 * Spread `onScroll` on the ScrollView (with `scrollEventThrottle={16}`) and put `scrim` inside the screen, after it.
 */
export function useStatusScrim() {
  const insets = useSafeAreaInsets()
  const [on, setOn] = useState(false)
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => setOn(e.nativeEvent.contentOffset.y > 116),
    [],
  )
  const scrim = on ? (
    <View
      pointerEvents="none"
      style={{ backgroundColor: TS.bg, height: insets.top, left: 0, position: 'absolute', right: 0, top: 0 }}
    />
  ) : null
  return { onScroll, scrollEventThrottle: 16, scrim }
}

type ProfileHeaderProps = {
  address: string
  /** At the right under the cover, beside the avatar: one button or a chip. */
  aside?: ReactNode
  /** What a screen reader says for the avatar ("Your avatar"). */
  avatarLabel: string
  /** Under the stats, e.g. the handshakes with you. */
  children?: ReactNode
  demo?: boolean
  /** The round buttons at the left and the right of the cover. */
  left?: ReactNode
  name: string
  right?: ReactNode
  /** Label and count pairs on one line: "12 Connections  14 Handshakes". */
  stats: readonly { label: string; value: number }[]
  /** The grey line under the name: the address, or the verified state. */
  subtitle?: string | null
  verified: boolean
}

/**
 * The top of a profile: a cover band in the hues of the person's orb, reaching under the status bar, with the avatar
 * overlapping its lower edge; then the name with the seal, a grey line and the stats. It is the one decorative moment
 * of the screen. Put it first in the scroll of a `TsScreen` with `top={false}`.
 */
export function ProfileHeader({
  address,
  aside,
  avatarLabel,
  children,
  demo,
  left,
  name,
  right,
  stats,
  subtitle,
  verified,
}: ProfileHeaderProps) {
  const insets = useSafeAreaInsets()
  const { from, to } = avatarLook(address, demo)
  return (
    <View>
      <View style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})`, height: insets.top + 116 }}>
        <View
          style={{
            backgroundImage: HIGHLIGHT,
            flex: 1,
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: TS_GUTTER,
            paddingTop: insets.top + 12,
          }}
        >
          <View>{left}</View>
          <View style={{ flexDirection: 'row', gap: 8 }}>{right}</View>
        </View>
      </View>
      <View
        accessibilityLabel={avatarLabel}
        accessibilityRole="image"
        accessible
        style={{
          alignItems: 'center',
          backgroundColor: TS.bg,
          borderRadius: AVATAR / 2,
          height: AVATAR,
          justifyContent: 'center',
          left: TS_GUTTER,
          position: 'absolute',
          top: insets.top + 116 - AVATAR / 2,
          width: AVATAR,
        }}
      >
        <TsAvatar address={address} demo={demo} size={AVATAR - 8} />
      </View>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          height: 50,
          justifyContent: 'flex-end',
          paddingHorizontal: TS_GUTTER,
          paddingTop: 6,
        }}
      >
        {aside}
      </View>
      <View style={{ paddingHorizontal: TS_GUTTER }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 32 }}>
          <TsText
            accessibilityRole="header"
            className="font-display-extrabold"
            numberOfLines={1}
            style={{ flexShrink: 1, fontSize: 24, letterSpacing: -0.84, lineHeight: 32 }}
          >
            {name}
          </TsText>
          {verified ? <TsSeal size={20} /> : null}
          {demo ? <TsTag label="DEMO" tone="outline" /> : null}
        </View>
        {subtitle ? (
          <TsText className="text-ts-text-2" style={{ lineHeight: 20, marginTop: 2 }}>
            {subtitle}
          </TsText>
        ) : null}
        {stats.length > 0 ? (
          <View style={{ columnGap: 16, flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
            {stats.map((s) => (
              <TsText className="text-ts-text-2" key={s.label} style={{ lineHeight: 20 }}>
                <TsText className="font-inter-semibold" style={{ lineHeight: 20 }}>
                  {s.value}
                </TsText>
                {` ${s.label}`}
              </TsText>
            ))}
          </View>
        ) : null}
        {children}
      </View>
    </View>
  )
}
