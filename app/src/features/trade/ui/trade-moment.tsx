import type { TradeSide } from '@tailseek/sdk/trade'
import { type ReactNode, useEffect, useState } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { countUnits, formatUnits } from '@/features/trade/util/trade-math'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { TS } from '@/features/ui/util/ts-colors'

type Props = {
  /** What the wallet holds of the side it receives: the token on a buy, lamports on a sell. */
  balance: bigint | null
  /** The token's decimals; a sell pays out in SOL and ignores them. */
  decimals: number
  /** False while the swap confirms, true once it landed. */
  done: boolean
  /** The quote's amount out, shown with "≈" until the balance tells the real one. */
  estimate: bigint | null
  /** The explorer link, when there is a signature. */
  explorer: ReactNode
  imageUrl?: string | null
  onClose: () => void
  side: TradeSide
  symbol: string
}

const STAGE = 120
const LOGO = 72
const BADGE = 28
const COUNT_MS = 600
// the handshake seal's spring; mass 1 because withSpring's own default is heavier and wobbles on
const POP = { damping: 11, mass: 1, stiffness: 170 } as const
const SOL = { decimals: 9, small: 4 } as const
const fade = (delay = 0) => FadeIn.delay(delay).duration(200).reduceMotion(ReduceMotion.Never)

/** 0 to 1 over `ms` from mount, easing out; 1 at once when `skip`. */
function useCountUp(ms: number, skip: boolean) {
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    if (skip) return
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - start) / ms)
      setProgress(1 - (1 - t) ** 3)
      if (t < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [ms, skip])
  return skip ? 1 : progress
}

type ReceivedProps = { amount: bigint; decimals: number; exact: boolean; small: number; still: boolean; unit: string }

/** The received amount counting up to its figure. Screen readers hear the final figure once, not every step. */
function Received({ amount, decimals, exact, small, still, unit }: ReceivedProps) {
  const progress = useCountUp(COUNT_MS, still)
  return (
    <TsText
      accessibilityLabel={`Swap done, received ${exact ? '' : 'about '}${formatUnits(amount, decimals, small)} ${unit}`}
      accessibilityLiveRegion="polite"
      adjustsFontSizeToFit
      numberOfLines={1}
      variant="title"
    >
      {`${exact ? '' : '≈ '}+${countUnits(amount, decimals, progress, small)} ${unit}`}
    </TsText>
  )
}

/**
 * The end of a swap. While it confirms, the token's logo sits in a ring that pulses calmly. When it lands the ring
 * bursts outward, the logo springs, a check badge pops onto it and the received amount counts up; the link and the
 * Done button follow a beat later when the moment opens already landed. With Reduce Motion nothing moves: the badge
 * and the amount fade in. The success buzz comes from the sheet, at the same moment.
 */
export function TradeMoment({ balance, decimals, done, estimate, explorer, imageUrl, onClose, side, symbol }: Props) {
  const reduce = useReducedMotion()
  const [openedDone] = useState(done)
  // the balance it opened on is the one before the swap, unless the sheet already saw it move
  const [start] = useState(balance)
  const gained = done && balance !== null && start !== null && balance > start ? balance - start : null
  const amount = gained ?? (done ? estimate : null)
  const unit = side === 'buy' ? { decimals, small: 6, symbol } : { ...SOL, symbol: 'SOL' }

  const pulse = useSharedValue(0)
  const burst = useSharedValue(0)
  const logo = useSharedValue(1)
  const badge = useSharedValue(0)

  useEffect(() => {
    if (reduce) {
      badge.set(withTiming(Number(done), { duration: 200, reduceMotion: ReduceMotion.Never }))
      return () => cancelAnimation(badge)
    }
    if (!done) {
      pulse.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1))
      return () => cancelAnimation(pulse)
    }
    pulse.set(withTiming(1, { duration: 200 }))
    burst.set(withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }))
    logo.set(withSequence(withTiming(0.9, { duration: 90 }), withSpring(1, POP)))
    badge.set(withDelay(140, withSpring(1, POP)))
    return () => {
      cancelAnimation(burst)
      cancelAnimation(logo)
      cancelAnimation(badge)
    }
  }, [badge, burst, done, logo, pulse, reduce])

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.5 * (1 - pulse.get()),
    transform: [{ scale: 1 + 0.32 * pulse.get() }],
  }))
  const burstStyle = useAnimatedStyle(() => ({
    opacity: burst.get() === 0 ? 0 : 0.7 * (1 - burst.get()),
    transform: [{ scale: 1 + 0.6 * burst.get() }],
  }))
  const logoStyle = useAnimatedStyle(() => ({ transform: [{ scale: logo.get() }] }))
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, badge.get() * 3),
    transform: [{ scale: reduce ? 1 : badge.get() }],
  }))

  const ring = {
    borderColor: TS.accent,
    borderRadius: LOGO / 2,
    borderWidth: 2,
    height: LOGO,
    position: 'absolute',
    width: LOGO,
  } as const
  const late = openedDone ? 450 : 0
  return (
    <View style={{ alignItems: 'center', paddingBottom: 16 }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ alignItems: 'center', height: STAGE, justifyContent: 'center', width: STAGE }}
      >
        <View
          style={{
            backgroundColor: TS.accentSoft,
            borderRadius: (LOGO + 20) / 2,
            height: LOGO + 20,
            position: 'absolute',
            width: LOGO + 20,
          }}
        />
        <Animated.View style={[ring, pulseStyle]} />
        <Animated.View style={[ring, burstStyle]} />
        <Animated.View style={logoStyle}>
          <TsTokenLogo size={LOGO} symbol={symbol} uri={imageUrl} />
          <Animated.View
            style={[
              {
                alignItems: 'center',
                backgroundColor: TS.accent,
                borderColor: TS.surface,
                borderRadius: BADGE / 2,
                borderWidth: 2,
                bottom: -4,
                height: BADGE,
                justifyContent: 'center',
                position: 'absolute',
                right: -4,
                width: BADGE,
              },
              badgeStyle,
            ]}
          >
            <TsIcon color={TS.surface} name="check" size={16} strokeWidth={2.5} />
          </Animated.View>
        </Animated.View>
      </View>
      <Animated.View entering={fade()} key={String(done)} style={{ alignItems: 'center', gap: 4, minHeight: 62 }}>
        {amount !== null ? (
          <Received
            amount={amount}
            decimals={unit.decimals}
            exact={gained !== null}
            small={unit.small}
            still={reduce}
            unit={unit.symbol}
          />
        ) : (
          <TsText accessibilityLiveRegion="polite" style={{ lineHeight: 36 }} variant="heading">
            {done ? 'Swap done' : 'Swap sent'}
          </TsText>
        )}
        <TsText className="text-ts-text-2">
          {!done ? 'Confirming onchain…' : amount !== null ? 'Swap done' : 'Your balance is updated.'}
        </TsText>
      </Animated.View>
      <Animated.View entering={fade(late)} style={{ alignItems: 'center', alignSelf: 'stretch' }}>
        {explorer}
        <View style={{ alignSelf: 'stretch', marginTop: 16 }}>
          <TsButton label="Done" onPress={onClose} />
        </View>
      </Animated.View>
    </View>
  )
}
