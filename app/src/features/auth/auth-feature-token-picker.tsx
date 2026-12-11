import { type MeResponse, type Preset, PRESET_TOGGLES, type PrivacyUpdate, type Profile } from '@tailseek/sdk'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { BackHandler, ScrollView, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'

import { hasPicked, rememberPicked, useSession } from '@/features/auth/data-access/session-provider'
import { useMyHoldings } from '@/features/auth/data-access/use-my-holdings'
import { OnboardFooter, OnboardHeader, OnboardIcon, OnboardLabel, OnboardTitle } from '@/features/auth/ui/onboard-parts'
import { PrivacyStep } from '@/features/auth/ui/privacy-step'
import { SeekerStep } from '@/features/auth/ui/seeker-step'
import { privacyPayload } from '@/features/auth/util/privacy-payload'
import { errorLine } from '@/features/auth/util/sign-in-error'
import { PRESET_NAMES } from '@/features/ui/ui/preset-chooser'
import { TsDivider } from '@/features/ui/ui/ts-divider'
import { TsNotice } from '@/features/ui/ui/ts-notice'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsBone, TsSkeleton, TsSkeletonRows } from '@/features/ui/ui/ts-skeleton'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsSwitch } from '@/features/ui/ui/ts-switch'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const POLL_MS = 10_000

type Step = 'bag' | 'privacy' | 'seeker'
/** A wallet new to this device walks all three; "Edit" on Me reopens the two that hold a choice. */
const FIRST_STEPS: Step[] = ['seeker', 'bag', 'privacy']
const EDIT_STEPS: Step[] = ['bag', 'privacy']

/**
 * After sign-in, and again from "Edit" on Me: the Seeker check (first time only), one switch per token of the wallet,
 * then the privacy preset. Nothing is saved until the last Continue, which writes the preset and the hidden tokens in
 * one request. Switched-off tokens, and every stablecoin, go into `hiddenTokens`. The trade scan fills the hold days in
 * the background, so both reads repeat while `metricsStatus` is pending; a failed poll keeps the list and the picks on
 * screen. A save writes the session as it is when the save returns, not as it was when Continue was pressed. A flipped
 * token shows the opposite of what the profile says.
 */
export function AuthFeatureTokenPicker() {
  const { authFetch, session, setSession } = useSession()
  const latest = useRef(session)
  useEffect(() => {
    latest.current = session
  }, [session])
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())
  const [preset, setPreset] = useState<Preset>(session?.profile.preset ?? 'social')
  const [at, setAt] = useState(0)

  const address = session?.address
  const [first] = useState(() => !address || !hasPicked(address))
  const steps = first ? FIRST_STEPS : EDIT_STEPS
  const me = useQuery({
    queryFn: () => authFetch<MeResponse>('/me'),
    queryKey: ['me', address],
    refetchInterval: (q) => (q.state.data?.metricsStatus === 'pending' ? POLL_MS : false),
    retry: false,
  })
  const pending = me.data?.metricsStatus === 'pending'
  const holdings = useMyHoldings({ refetchInterval: pending ? POLL_MS : false })
  const save = useMutation({
    mutationFn: (update: PrivacyUpdate) =>
      authFetch<{ profile: Profile }>('/me/privacy', { body: update, method: 'PUT' }),
  })
  const saving = save.isPending

  /** Every step change drops the result of an old save, so its notice and "Try again" do not come back. */
  const go = (to: number) => {
    save.reset()
    setAt(to)
  }
  /** Leaves without saving: into the app after a failed wallet read, or back to Me from Edit. */
  const skip = () => {
    if (session) setSession({ ...session, pickerDone: true })
  }
  // Android back does what the header back does. On the first step of a first run there is none, so it leaves the app
  // as it always did. Subscribed again on every render, so it never holds an old step or session.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (at === 0 && first) return false
      if (saving) return true
      if (at === 0) skip()
      else go(at - 1)
      return true
    })
    return () => sub.remove()
  })

  if (!session) return null

  const step = steps[at]
  const list = holdings.data?.holdings ?? []
  // A server from before the logos sends no quotes.
  const logoOf = (t: string) => holdings.data?.quotes?.find((q) => q.token === t)?.imageUrl
  const previous = session.profile.hiddenTokens
  const isOff = (t: string) => previous.includes(t) !== flipped.has(t)
  const flip = (t: string) => {
    tapSelection()
    setFlipped((f) => {
      const next = new Set(f)
      if (!next.delete(t)) next.add(t)
      return next
    })
  }
  const shown = list.filter((h) => !h.isStable && !isOff(h.token))

  const onSave = () => {
    const off = new Set(list.filter((h) => isOff(h.token)).map((h) => h.token))
    const update = privacyPayload(session.profile, list, off, preset, PRESET_TOGGLES[session.profile.preset])
    save.mutate(update, {
      onSuccess: ({ profile }) => {
        rememberPicked(session.address, update.hiddenTokens)
        if (latest.current) setSession({ ...latest.current, pickerDone: true, profile })
      },
    })
  }
  const next = () => go(at + 1)

  const failed = holdings.isError && !holdings.data

  return (
    <TsScreen>
      <OnboardHeader
        backDisabled={saving}
        // Edit has somewhere to go back to from its first step: Me, with nothing changed.
        onBack={at > 0 ? () => go(at - 1) : first ? undefined : skip}
        step={at + 1 + (first ? 1 : 0)}
        total={steps.length + (first ? 1 : 0)}
      />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 16, paddingHorizontal: TS_GUTTER, paddingTop: 24 }}
        style={{ flex: 1 }}
      >
        <Animated.View entering={FadeIn.duration(220)} key={step} style={{ flexGrow: 1 }}>
          {step === 'seeker' ? <SeekerStep profile={me.data?.profile ?? session.profile} /> : null}

          {step === 'bag' ? (
            <>
              <OnboardTitle sub="Switched-off tokens stay hidden." title="Pick your bag" />
              {holdings.isPending ? (
                <TsSkeleton label="Reading your wallet">
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 24 }}>
                    <TsBone line={18} width={96} />
                    <TsBone line={18} width={104} />
                  </View>
                  <View style={{ marginTop: 8 }}>
                    <TsSkeletonRows
                      count={5}
                      flush
                      height={65}
                      leading={40}
                      trailing={<TsBone height={30} radius={15} width={50} />}
                    />
                  </View>
                </TsSkeleton>
              ) : null}
              {failed ? (
                <View style={{ marginTop: 24 }}>
                  <TsNotice text={errorLine(holdings.error)} title="Can't read your wallet" />
                </View>
              ) : null}
              {holdings.isSuccess && list.length === 0 ? (
                <TsState kind="empty" text="No tokens in this wallet yet. Nothing to hide." />
              ) : null}
              {list.length > 0 ? (
                <>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 24 }}>
                    <OnboardLabel>In this wallet</OnboardLabel>
                    <TsText variant="meta">{`${shown.length} of ${list.length} showing`}</TsText>
                  </View>
                  <View style={{ marginTop: 8 }}>
                    {list.map((h, i) => (
                      <View key={h.token}>
                        {i > 0 ? <TsDivider /> : null}
                        <View style={{ justifyContent: 'center', minHeight: 64 }}>
                          {h.isStable ? (
                            <View
                              accessibilityLabel={`${h.symbol}, always hidden`}
                              accessible
                              style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}
                            >
                              <TsTokenLogo size={40} symbol={h.symbol} uri={logoOf(h.token)} />
                              <View style={{ flex: 1 }}>
                                <TsText className="text-ts-text-2" variant="rowTitle">
                                  {h.symbol}
                                </TsText>
                                <TsText variant="meta">Stablecoin</TsText>
                              </View>
                              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                                <OnboardIcon color={TS.text3} name="lock" size={14} strokeWidth={2} />
                                <TsText className="text-ts-text-3" variant="meta">
                                  Always hidden
                                </TsText>
                              </View>
                            </View>
                          ) : (
                            <TsSwitch
                              label={h.symbol}
                              leading={<TsTokenLogo size={40} symbol={h.symbol} uri={logoOf(h.token)} />}
                              onChange={() => flip(h.token)}
                              subtitle={
                                h.holdDays !== null
                                  ? `Held ${h.holdDays} ${h.holdDays === 1 ? 'day' : 'days'}`
                                  : undefined
                              }
                              value={!isOff(h.token)}
                            />
                          )}
                        </View>
                      </View>
                    ))}
                  </View>
                  <View
                    style={{
                      backgroundColor: TS.fill,
                      borderRadius: 16,
                      flexDirection: 'row',
                      gap: 10,
                      marginTop: 16,
                      paddingHorizontal: 14,
                      paddingVertical: 12,
                    }}
                  >
                    <OnboardIcon color={TS.text2} name="eyeOff" size={20} />
                    <TsText style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>
                      Amounts never show. Cards show tier, hold time and percentages.
                    </TsText>
                  </View>
                </>
              ) : null}
            </>
          ) : null}

          {step === 'privacy' ? (
            <PrivacyStep
              disabled={saving}
              onChange={(p) => {
                save.reset()
                setPreset(p)
              }}
              preset={preset}
              profile={me.data?.profile ?? session.profile}
              shown={shown.map((h) => ({ imageUrl: logoOf(h.token), symbol: h.symbol }))}
            />
          ) : null}
        </Animated.View>
      </ScrollView>

      {step === 'seeker' ? <OnboardFooter primary={{ label: 'Continue', onPress: next }} /> : null}
      {step === 'bag' ? (
        failed ? (
          <OnboardFooter
            primary={{
              disabled: holdings.isFetching,
              label: holdings.isFetching ? 'Retrying…' : 'Retry',
              onPress: () => void holdings.refetch(),
            }}
            secondary={{ label: 'Skip for now', onPress: skip }}
          />
        ) : (
          <OnboardFooter primary={{ disabled: holdings.isPending, label: 'Continue', onPress: next }} />
        )
      ) : null}
      {step === 'privacy' ? (
        <OnboardFooter
          primary={{
            disabled: saving,
            label: saving ? 'Saving…' : save.isError ? 'Try again' : `Continue as ${PRESET_NAMES[preset]}`,
            onPress: onSave,
          }}
        >
          {save.isError ? <TsNotice text={errorLine(save.error)} title="Can't save" /> : null}
        </OnboardFooter>
      ) : null}
    </TsScreen>
  )
}
