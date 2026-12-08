import { avatarSvg } from '@tailseek/sdk'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useState } from 'react'
import { Animated, Easing, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'

import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelWordmark } from '@/features/pixel/ui/pixel-art'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelTicker } from '@/features/pixel/ui/pixel-ticker'
import { PX } from '@/features/pixel/util/pixel-colors'
import { useWalletConnect } from '@/features/wallet/ui/wallet-ui-connect-button'

// Example faces on the radar: fixed seeds, so the hero looks the same every launch. Angle in degrees, distance 0..1.
const FACES = [
  { a: -100, d: 0.78, seed: 'rara.skr' },
  { a: -40, d: 0.62, seed: 'andi.skr' },
  { a: 20, d: 0.82, seed: 'budi.skr' },
  { a: 95, d: 0.55, seed: 'citra.skr' },
  { a: 160, d: 0.8, seed: 'dewi.skr' },
  { a: 215, d: 0.45, seed: 'eko.skr' },
]
const FACE_XML = FACES.map((f) => avatarSvg(f.seed))

/** The hero: a glowing radar with a sweeping beam. One looping rotation on the native thread; still with Reduce Motion. */
function RadarHero({ size }: { size: number }) {
  const reduce = useReduceMotion()
  const [spin] = useState(() => new Animated.Value(0))

  useEffect(() => {
    if (reduce) return
    const loop = Animated.loop(
      Animated.timing(spin, { duration: 4000, easing: Easing.linear, toValue: 1, useNativeDriver: true }),
    )
    loop.start()
    return () => loop.stop()
  }, [reduce, spin])

  const r = size / 2
  const face = Math.round(size * 0.11)
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: size, width: size }}
    >
      <View
        style={{
          backgroundImage: `radial-gradient(circle, ${PX.amber} 0%, ${PX.orange} 28%, ${PX.magenta} 55%, ${PX.violet} 78%, ${PX.dusk} 100%)`,
          borderRadius: r,
          boxShadow: `0 0 48px ${PX.violet}AA`,
          height: size,
          width: size,
        }}
      />
      {[0.33, 0.66].map((k) => (
        <View
          key={k}
          style={{
            borderColor: `${PX.cream}55`,
            borderRadius: r * k,
            borderWidth: 1.5,
            height: size * k,
            left: r - r * k,
            position: 'absolute',
            top: r - r * k,
            width: size * k,
          }}
        />
      ))}
      <Animated.View
        style={{
          height: size,
          left: 0,
          position: 'absolute',
          top: 0,
          transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
          width: size,
        }}
      >
        <View
          style={{
            backgroundImage: `linear-gradient(to top, ${PX.cream}CC, ${PX.cream}00)`,
            height: r,
            left: r - 3,
            position: 'absolute',
            top: 0,
            width: 6,
          }}
        />
      </Animated.View>
      <View
        style={{
          backgroundColor: PX.cream,
          borderColor: PX.ink,
          borderWidth: 3,
          height: 14,
          left: r - 7,
          position: 'absolute',
          top: r - 7,
          width: 14,
        }}
      />
      {FACES.map((f, i) => {
        const rad = (f.a * Math.PI) / 180
        return (
          <View
            key={f.seed}
            style={{
              borderColor: PX.ink,
              borderWidth: 2,
              left: r + Math.cos(rad) * r * f.d - face / 2,
              position: 'absolute',
              top: r + Math.sin(rad) * r * f.d - face / 2,
            }}
          >
            <SvgXml height={face} width={face} xml={FACE_XML[i]} />
          </View>
        )
      })}
    </View>
  )
}

/** The first screen: what the app is, and one way in. Shown until a wallet is connected. */
export function ConnectFeature() {
  const { connect } = useMobileWallet()
  const { connecting, handleConnect } = useWalletConnect(connect)
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()

  return (
    <NightSky>
      <View
        className="flex-1 justify-between px-4"
        style={{ paddingBottom: insets.bottom + 12, paddingTop: insets.top + 24 }}
      >
        <View className="items-center gap-6">
          <RadarHero size={Math.min(width - 48, 340)} />
          <View className="items-center gap-3">
            <View style={{ filter: `drop-shadow(0 0 10px ${PX.orange}AA)` }}>
              <PixelWordmark scale={7} />
            </View>
            <PixelText style={{ color: PX.gold }} variant="label">
              SPOT YOUR PEOPLE AT ANY EVENT
            </PixelText>
          </View>
        </View>

        <View className="gap-4">
          <PixelButton label="CONNECT WALLET" loading={connecting} onPress={() => void handleConnect()} size="lg" />
          <PixelText className="text-center" variant="small">
            Connecting shares your wallet address only. Nothing is sent from it.
          </PixelText>
          <PixelTicker text="HOLD THE SAME BAG ■ FIND THEM ON THE RADAR ■ WAVE, MEET, SHAKE HANDS ■" />
        </View>
      </View>
    </NightSky>
  )
}
