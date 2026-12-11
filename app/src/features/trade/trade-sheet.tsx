import { getBase58Decoder, getBase64Encoder, getTransactionDecoder, type Signature } from '@solana/kit'
import {
  type PayQuoteResponse,
  type PayTxResponse,
  TRADE_MAX_LAMPORTS,
  TRADE_MIN_LAMPORTS,
  type TradeSide,
} from '@tailseek/sdk/trade'
import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { Linking, Pressable, TextInput, View } from 'react-native'
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { APP_CLUSTER, APP_IS_MAINNET, explorerUrl } from '@/features/cluster/data-access/cluster-store'
import { createSolanaClient } from '@/features/cluster/data-access/create-solana-client'
import { useWallet } from '@/features/core/data-access/use-wallet'
import { quoteLabel } from '@/features/holdings/util/quote'
import { usePayQuote } from '@/features/trade/data-access/use-pay-quote'
import { usePayWallet } from '@/features/trade/data-access/use-pay-wallet'
import { confirmSent, QUOTE_MAX_AGE_MS, tradeFailure } from '@/features/trade/util/trade-send'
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
import { tapLight, tapSuccess, tapWarning } from '@/features/ui/util/haptics'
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

type Phase = 'form' | 'sent' | 'waiting' | 'unseen' | 'done'

const POLL_MS = 3_000
const POLL_TRIES = 10
/** A close that can also come after the send gets this many balance reads before it counts as a cancel. */
const CANCEL_CHECKS = 3
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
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
 * hold (sell) and sees a live estimate; the button asks our server for the swap of that exact amount for their own
 * address and hands it, unchanged, to the connected wallet to sign and send, which returns to the app. The sheet then
 * confirms the signature onchain, or watches the balance when it cannot tell. A devnet build has no mainnet wallet
 * session, so it opens Jupiter's page instead.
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
  const { authFetch } = useSession()
  const { account, getTransactionSigner } = useWallet()
  const wallet = usePayWallet(mint)
  const { refetch } = wallet
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [signature, setSignature] = useState<string | null>(null)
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
  const ready = !!w && settled && !block && !quoteError && !tooFar && out !== null && !busy

  const landed = useCallback(() => {
    tapSuccess()
    void queryClient.invalidateQueries({ queryKey: ['pay-wallet'] })
    void queryClient.invalidateQueries({ queryKey: ['holdings'] })
    setPhase('done')
  }, [queryClient])

  function failed(line: string) {
    tapWarning()
    setNotice(line)
    setPhase('form')
  }

  // When the signature cannot be confirmed: poll the balance until it moves.
  useEffect(() => {
    if (phase !== 'waiting') return
    let left = POLL_TRIES
    const check = async () => {
      const { data } = await refetch()
      if (data && data.amount !== before.current) {
        clearInterval(timer)
        landed()
      } else if (--left <= 0) {
        clearInterval(timer)
        setPhase('unseen')
      }
    }
    const timer = setInterval(() => void check(), POLL_MS)
    return () => clearInterval(timer)
  }, [landed, phase, refetch])

  /** Whether the token balance moved within a few reads: a send the wallet's error did not report. */
  async function balanceMoved() {
    for (let i = 0; i < CANCEL_CHECKS; i++) {
      await wait(2_000)
      const { data } = await refetch()
      if (data && data.amount !== before.current) return true
    }
    return false
  }

  async function walletFailed(error: unknown) {
    const failure = tradeFailure(error)
    if (failure === 'cancelled') return setNotice('Cancelled. Nothing was sent.')
    if (failure === 'not_sent') return failed('Wallet did not send it. Try again.')
    if (failure === 'expired') {
      void quote.refetch()
      return failed('Took too long. Try again.')
    }
    if (failure === 'check') return setPhase('waiting')
    setNotice('Checking your wallet…')
    if (await balanceMoved()) return landed()
    setNotice('Cancelled. Nothing was sent.')
  }

  async function trade() {
    if (!w || amount === null || busy) return
    tapLight()
    setNotice(null)
    if (!APP_IS_MAINNET || !account) {
      await Linking.openURL(jupiterPage(side, mint)).catch(() => undefined)
      return
    }
    setBusy(true)
    setSignature(null)
    before.current = w.amount
    try {
      if (Date.now() - quote.dataUpdatedAt > QUOTE_MAX_AGE_MS) {
        const fresh = await quote.refetch()
        // the new numbers show first; the person taps again on them
        if (fresh.isError || !fresh.data || impactBlock(fresh.data.priceImpactPct)) return
      }
      const client = createSolanaClient(APP_CLUSTER)
      const [tx, slot] = await Promise.all([
        authFetch<PayTxResponse>('/pay/tx', { body: { side, mint, amount: String(amount) } }),
        client.rpc.getSlot({ commitment: 'confirmed' }).send(),
      ])
      const { inAmount, outAmount, priceImpactPct } = tx
      // the lines show the quote this swap was built from, the one the wallet signs
      queryClient.setQueryData<PayQuoteResponse>(['pay-quote', side, mint, String(amount)], {
        inAmount,
        outAmount,
        priceImpactPct,
      })
      const transaction = getTransactionDecoder().decode(getBase64Encoder().encode(tx.transaction))
      let sent: Signature
      try {
        const [bytes] = await getTransactionSigner(account.address, slot).signAndSendTransactions([transaction])
        if (!bytes) throw new Error('The wallet returned no signature.')
        sent = getBase58Decoder().decode(bytes) as Signature
      } catch (error) {
        await walletFailed(error)
        return
      }
      setSignature(sent)
      setPhase('sent')
      try {
        const outcome = await confirmSent({
          blockHeight: () => client.rpc.getBlockHeight({ commitment: 'confirmed' }).send(),
          lastValidBlockHeight: BigInt(tx.lastValidBlockHeight),
          status: async () => (await client.rpc.getSignatureStatuses([sent]).send()).value[0] ?? null,
          wait,
        })
        if (outcome === 'confirmed') landed()
        else if (outcome === 'failed') failed('Swap failed. Only the network fee was spent.')
        else {
          void quote.refetch()
          failed('Took too long. Try again.')
        }
      } catch {
        setPhase('waiting')
      }
    } catch (error) {
      // the server or the RPC failed before the wallet opened, so nothing was sent
      failed(
        error instanceof ApiError && error.code !== 'network' ? error.message : 'Solana did not answer. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  const explorer = signature ? (
    <Pressable
      accessibilityLabel="View on explorer"
      accessibilityRole="link"
      onPress={() => void Linking.openURL(explorerUrl(signature))}
      style={{ justifyContent: 'center', minHeight: 44 }}
    >
      <TsText className="font-inter-medium" style={{ color: TS.accent, fontSize: 14 }}>
        View on explorer
      </TsText>
    </Pressable>
  ) : null

  const verb = side === 'buy' ? 'Buy' : 'Sell'
  return (
    <TsSheet
      leading={<TsTokenLogo size={40} uri={imageUrl} />}
      modal
      onClose={onClose}
      subtitle={quoteLabel({ change24hPct, priceUsd }) ?? undefined}
      title={`${verb} ${symbol}`}
    >
      {phase === 'done' || phase === 'sent' ? (
        <Animated.View entering={fade} key={phase} style={{ alignItems: 'center', gap: 6, paddingVertical: 16 }}>
          <TsText accessibilityLiveRegion="polite" variant="heading">
            {phase === 'done' ? 'Swap done' : 'Swap sent'}
          </TsText>
          <TsText className="text-ts-text-2">
            {phase === 'done' ? 'Your balance is updated.' : 'Confirming onchain…'}
          </TsText>
          {explorer}
          <View style={{ alignSelf: 'stretch', marginTop: 16 }}>
            <TsButton label="Done" onPress={onClose} />
          </View>
        </Animated.View>
      ) : phase !== 'form' ? (
        <Animated.View entering={fade} key={phase} style={{ alignItems: 'center', gap: 6, paddingVertical: 16 }}>
          <TsText accessibilityLiveRegion="polite" variant="rowTitle">
            {phase === 'waiting' ? 'Checking for the swap' : 'No swap seen yet'}
          </TsText>
          <TsText className="text-center text-ts-text-2">
            {phase === 'waiting' ? 'This updates once it lands.' : 'If you approved, it can take a moment.'}
          </TsText>
          {explorer}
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
              {block ??
                quoteError ??
                tooFar ??
                (busy ? (notice ?? 'Approve in your wallet.') : notice) ??
                (APP_IS_MAINNET ? 'Your wallet opens to approve.' : 'Opens Jupiter to swap.')}
            </TsText>
          </View>
        </Animated.View>
      )}
    </TsSheet>
  )
}
