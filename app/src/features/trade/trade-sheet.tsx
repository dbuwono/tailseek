import { payLink, TRADE_MAX_LAMPORTS, TRADE_MIN_LAMPORTS, type TradeSide } from '@tailseek/sdk/trade'
import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { AppState, Linking, TextInput, View } from 'react-native'
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated'

import { API_URL, ApiError } from '@/features/auth/data-access/api-fetch'
import { quoteLabel } from '@/features/holdings/util/quote'
import { usePayQuote } from '@/features/trade/data-access/use-pay-quote'
import { usePayWallet } from '@/features/trade/data-access/use-pay-wallet'
import {
  buyChips,
  buyBlock,
  formatSol,
  formatUnits,
  formatUsd,
  impactBlock,
  impactLine,
  jupiterPage,
  lamportsToUsd,
  maxBuyUsd,
  parseUsd,
  percentOf,
  SELL_PCT,
  sellBlock,
  usdToLamports,
} from '@/features/trade/util/trade-math'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsChip } from '@/features/ui/ui/ts-chip'
import { TsSheet } from '@/features/ui/ui/ts-sheet'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapLight, tapSuccess } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

export type TradeSheetProps = {
  side: TradeSide
  mint: string
  symbol: string
  imageUrl?: string | null
  priceUsd?: number | null
  change24hPct?: number | null
  onClose: () => void
}

type Phase = 'form' | 'waiting' | 'unseen' | 'done'

const POLL_MS = 3_000
const POLL_TRIES = 10
const BIG = { fontSize: 44, letterSpacing: -1.5, lineHeight: 52 } as const
const fade = FadeIn.duration(200).reduceMotion(ReduceMotion.System)

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return settled
}

/** A line that fades in whenever its text changes, so a new estimate reads as new. */
function Live({ children, text }: { children: ReactNode; text: string }) {
  return (
    <Animated.View entering={fade} key={text}>
      {children}
    </Animated.View>
  )
}

/**
 * Buy a token with SOL, or sell it for SOL, through Jupiter. The person picks dollars (buy) or a share of what they
 * hold (sell) and sees a live estimate; the button opens their wallet on a Solana Pay link, so the wallet signs and
 * sends a swap our server built for that exact amount. Back in the app it watches the balance until the swap lands.
 */
export function TradeSheet({
  change24hPct = null,
  imageUrl,
  mint,
  onClose,
  priceUsd = null,
  side,
  symbol,
}: TradeSheetProps) {
  const queryClient = useQueryClient()
  const wallet = usePayWallet(mint)
  const { refetch } = wallet
  const [usdText, setUsdText] = useState('25')
  const [pct, setPct] = useState<number>(50)
  const [phase, setPhase] = useState<Phase>('form')
  const before = useRef<bigint | null>(null)
  const usd = useDebounced(parseUsd(usdText), 350)

  const w = wallet.data
  const maxUsd = w?.solUsd ? maxBuyUsd(w.lamports, w.solUsd) : null
  const chips = maxUsd === null ? [] : buyChips(maxUsd)
  // Until they type, the default amount drops to what the wallet can pay, so the sheet never opens on "Not enough SOL".
  const [typed, setTyped] = useState(false)
  const [fitted, setFitted] = useState(false)
  if (!fitted && maxUsd !== null) {
    setFitted(true)
    const start = parseUsd(usdText)
    if (!typed && start !== null && start > maxUsd && chips.length > 0) {
      setUsdText(String(chips.at(-2)?.usd ?? chips[0]!.usd))
    }
  }
  const amount = !w
    ? null
    : side === 'sell'
      ? percentOf(w.amount, pct)
      : usd !== null && w.solUsd
        ? usdToLamports(usd, w.solUsd)
        : null
  const quotable =
    amount !== null &&
    amount > 0n &&
    (side === 'sell' || (amount >= TRADE_MIN_LAMPORTS && amount <= TRADE_MAX_LAMPORTS))
  const quote = usePayQuote(side, mint, phase === 'form' && quotable ? amount : null)
  const block = !w
    ? null
    : side === 'sell'
      ? sellBlock(amount ?? 0n, w.lamports)
      : w.solUsd
        ? buyBlock(amount, w.lamports)
        : 'SOL price unavailable'
  // the button sends what the lines show, so it waits for the typed dollars to settle into them
  const settled = side === 'sell' || parseUsd(usdText) === usd
  const quoteError = quote.isError
    ? quote.error instanceof ApiError
      ? quote.error.message
      : "Quote didn't load."
    : null
  const out = quote.data && !quote.isPlaceholderData ? BigInt(quote.data.outAmount) : null
  const tooFar = out !== null && quote.data ? impactBlock(quote.data.priceImpactPct) : null
  const ready = !!w && settled && !block && !quoteError && !tooFar && out !== null

  // After the wallet: poll the balance until it moves, then refresh what the rest of the app shows.
  useEffect(() => {
    if (phase !== 'waiting') return
    let left = POLL_TRIES
    let timer: ReturnType<typeof setInterval> | undefined
    const check = async () => {
      const { data } = await refetch()
      if (data && data.amount !== before.current) {
        clearInterval(timer)
        tapSuccess()
        void queryClient.invalidateQueries({ queryKey: ['holdings'] })
        setPhase('done')
      } else if (--left <= 0) {
        clearInterval(timer)
        setPhase('unseen')
      }
    }
    const start = () => {
      clearInterval(timer)
      left = POLL_TRIES
      timer = setInterval(() => void check(), POLL_MS)
    }
    start()
    const sub = AppState.addEventListener('change', (state) => (state === 'active' ? start() : clearInterval(timer)))
    return () => {
      sub.remove()
      clearInterval(timer)
    }
  }, [phase, queryClient, refetch])

  async function trade() {
    if (!w || amount === null) return
    tapLight()
    before.current = w.amount
    try {
      await Linking.openURL(payLink(API_URL, side, mint, amount))
    } catch {
      // no app takes solana: links here, so Jupiter's page signs through the phone's wallet instead
      await Linking.openURL(jupiterPage(side, mint)).catch(() => undefined)
    }
    setPhase('waiting')
  }

  const verb = side === 'buy' ? 'Buy' : 'Sell'
  return (
    <TsSheet
      leading={<TsTokenLogo size={40} uri={imageUrl} />}
      modal
      onClose={onClose}
      subtitle={quoteLabel({ change24hPct, priceUsd }) ?? undefined}
      title={`${verb} ${symbol}`}
    >
      {phase === 'done' ? (
        <Animated.View entering={fade} key="done" style={{ alignItems: 'center', gap: 6, paddingVertical: 16 }}>
          <TsText variant="heading">Swap sent</TsText>
          <TsText className="text-ts-text-2">Your balance is updated.</TsText>
          <View style={{ alignSelf: 'stretch', marginTop: 16 }}>
            <TsButton label="Done" onPress={onClose} />
          </View>
        </Animated.View>
      ) : phase !== 'form' ? (
        <Animated.View entering={fade} key={phase} style={{ alignItems: 'center', gap: 6, paddingVertical: 16 }}>
          <TsText accessibilityLiveRegion="polite" variant="rowTitle">
            {phase === 'waiting' ? 'Finish in your wallet' : 'No swap seen yet'}
          </TsText>
          <TsText className="text-center text-ts-text-2">
            {phase === 'waiting' ? 'This updates once the swap lands.' : 'If you signed, it can take a moment.'}
          </TsText>
          <View style={{ alignSelf: 'stretch', flexDirection: 'row', gap: 8, marginTop: 16 }}>
            <View style={{ flex: 1 }}>
              <TsButton
                label="Back"
                onPress={() => {
                  tapLight()
                  setPhase('form')
                }}
                variant="secondary"
              />
            </View>
            {phase === 'unseen' ? (
              <View style={{ flex: 1 }}>
                <TsButton
                  label="Check again"
                  onPress={() => {
                    tapLight()
                    setPhase('waiting')
                  }}
                />
              </View>
            ) : null}
          </View>
        </Animated.View>
      ) : (
        <Animated.View entering={fade} key="form" style={{ gap: 16 }}>
          {side === 'buy' ? (
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'center' }}>
              <TsText className="font-display-extrabold" style={BIG}>
                $
              </TsText>
              <TextInput
                accessibilityLabel="Amount in US dollars"
                className="font-display-extrabold text-ts-text"
                cursorColor={TS.accent}
                keyboardType="decimal-pad"
                maxLength={7}
                onChangeText={(text) => {
                  setTyped(true)
                  setUsdText(text.replace(/[^\d.]/g, ''))
                }}
                placeholder="0"
                placeholderTextColor={TS.text3}
                selectionColor={TS.accentSoft}
                style={{ ...BIG, minWidth: 28, paddingVertical: 0 }}
                value={usdText}
              />
            </View>
          ) : (
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Live text={String(out)}>
                <TsText className="font-display-extrabold" style={BIG}>
                  {out === null
                    ? '–'
                    : w?.solUsd
                      ? `~${formatUsd(lamportsToUsd(out, w.solUsd))}`
                      : `~${formatSol(out)}`}
                </TsText>
              </Live>
              <TsText variant="meta">{out !== null && w?.solUsd ? `${formatSol(out)} SOL` : 'You get'}</TsText>
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
            {side === 'buy'
              ? chips.map((chip) => (
                  <TsChip
                    active={parseUsd(usdText) === chip.usd}
                    key={chip.label}
                    label={chip.label}
                    onPress={() => {
                      setTyped(true)
                      setUsdText(String(chip.usd))
                    }}
                  />
                ))
              : SELL_PCT.map((chip) => (
                  <TsChip
                    active={pct === chip}
                    key={chip}
                    label={chip === 100 ? 'Max' : `${chip}%`}
                    onPress={() => setPct(chip)}
                  />
                ))}
          </View>
          <View style={{ alignItems: 'center', gap: 4, minHeight: 64 }}>
            {wallet.isError ? (
              <TsText className="text-ts-text-2">Balance didn&apos;t load.</TsText>
            ) : !w ? (
              <TsText className="text-ts-text-2">Loading balance…</TsText>
            ) : side === 'buy' ? (
              <>
                <Live text={String(out)}>
                  <TsText variant="rowTitle">
                    {out === null ? 'You get –' : `You get ~${formatUnits(out, w.decimals)} ${symbol}`}
                  </TsText>
                </Live>
                <TsText variant="meta">
                  {`${amount ? `Pay ${formatSol(amount)} SOL · ` : ''}balance ${formatSol(w.lamports)} SOL`}
                </TsText>
              </>
            ) : (
              <TsText variant="meta">
                {`Selling ${formatUnits(amount ?? 0n, w.decimals)} of ${formatUnits(w.amount, w.decimals)} ${symbol}`}
              </TsText>
            )}
            {quote.data && !quote.isPlaceholderData && impactLine(quote.data.priceImpactPct) ? (
              <TsText style={{ color: TS.down }} variant="meta">
                {impactLine(quote.data.priceImpactPct)}
              </TsText>
            ) : null}
          </View>
          <View style={{ gap: 8 }}>
            <TsButton
              disabled={!wallet.isError && !ready}
              label={wallet.isError ? 'Retry' : `${verb} ${symbol}`}
              onPress={wallet.isError ? () => void refetch() : () => void trade()}
            />
            <TsText accessibilityLiveRegion="polite" className="text-center" variant="meta">
              {block ?? quoteError ?? tooFar ?? 'Opens your wallet to sign.'}
            </TsText>
          </View>
        </Animated.View>
      )}
    </TsSheet>
  )
}
