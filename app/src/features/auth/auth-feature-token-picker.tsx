import { type HoldingsResponse, type MeResponse, PRESET_TOGGLES, type PrivacyUpdate, type Profile } from '@tailseek/sdk'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { rememberPicked, useSession } from '@/features/auth/data-access/session-provider'
import { ownToggles } from '@/features/auth/util/own-toggles'
import { pickerHiddenTokens } from '@/features/auth/util/picker-hidden-tokens'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { TaliIcon } from '@/features/pixel/ui/pixel-art'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelToggle } from '@/features/pixel/ui/pixel-controls'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelToast } from '@/features/pixel/ui/pixel-toast'

const POLL_MS = 10_000

/**
 * After sign-in: one switch per token of the wallet. Switched-off tokens, and every stablecoin, go into `hiddenTokens`.
 * The trade scan fills the hold days in the background, so both reads repeat while `metricsStatus` is pending.
 */
export function AuthFeatureTokenPicker() {
  const { authFetch, session, setSession } = useSession()
  // the session at the time the save returns, not the one of the render that pressed Continue
  const latest = useRef(session)
  useEffect(() => {
    latest.current = session
  }, [session])
  const insets = useSafeAreaInsets()
  // true = the user flipped it, so the switch shows the opposite of what the profile says
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())

  const address = session?.address
  const me = useQuery({
    queryFn: () => authFetch<MeResponse>('/me'),
    queryKey: ['me', address],
    refetchInterval: (q) => (q.state.data?.metricsStatus === 'pending' ? POLL_MS : false),
    retry: false,
  })
  const pending = me.data?.metricsStatus === 'pending'
  const holdings = useQuery({
    queryFn: () => authFetch<HoldingsResponse>('/me/holdings'),
    queryKey: ['holdings', address],
    refetchInterval: pending ? POLL_MS : false,
    retry: false,
  })
  const save = useMutation({
    mutationFn: (update: PrivacyUpdate) =>
      authFetch<{ profile: Profile }>('/me/privacy', { body: update, method: 'PUT' }),
  })

  if (!session) return null

  const list = holdings.data?.holdings ?? []
  const previous = session.profile.hiddenTokens
  const isOff = (t: string) => previous.includes(t) !== flipped.has(t)
  const flip = (t: string) =>
    setFlipped((f) => {
      const next = new Set(f)
      if (!next.delete(t)) next.add(t)
      return next
    })

  const onContinue = () => {
    const { autoApprove, preset } = session.profile
    const off = new Set(list.filter((h) => isOff(h.token)).map((h) => h.token))
    const hiddenTokens = pickerHiddenTokens(list, off, previous)
    save.mutate(
      { autoApprove, hiddenTokens, preset, toggles: ownToggles(session.profile, PRESET_TOGGLES[preset]) },
      {
        onSuccess: ({ profile }) => {
          rememberPicked(session.address, hiddenTokens)
          if (latest.current) setSession({ ...latest.current, pickerDone: true, profile })
        },
      },
    )
  }
  const skip = () => setSession({ ...session, pickerDone: true })

  // a failed background poll keeps the list and the picks on screen
  const failed = holdings.isError && !holdings.data

  return (
    <NightSky>
      <View className="flex-1 px-4" style={{ paddingBottom: insets.bottom + 16, paddingTop: insets.top + 32 }}>
        <View className="gap-3 pb-4">
          <PixelText className="text-center text-xl" variant="title">
            PICK YOUR BAG
          </PixelText>
          <PixelText className="text-center">
            Tokens you switch off never show to anyone. Amounts are never shown.
          </PixelText>
        </View>

        <ScrollView className="flex-1" contentContainerClassName="gap-3 pb-4">
          {holdings.isPending ? (
            <PixelPanel>
              <PixelText className="p-4 text-center" variant="label">
                READING YOUR WALLET…
              </PixelText>
            </PixelPanel>
          ) : null}
          {failed ? (
            <PixelToast
              text={holdings.error instanceof Error ? holdings.error.message : 'Something went wrong.'}
              title="CAN'T READ YOUR WALLET"
              tone="danger"
            />
          ) : null}
          {holdings.isSuccess && list.length === 0 ? (
            <View className="items-center gap-3 py-6">
              <TaliIcon size={80} />
              <PixelText className="text-center">No tokens in this wallet yet. Nothing to hide.</PixelText>
            </View>
          ) : null}
          {list.map((h) => (
            <PixelPanel key={h.token}>
              <View
                accessibilityLabel={h.isStable ? `${h.symbol}, always hidden` : undefined}
                accessible={h.isStable}
                className="gap-1 px-3 py-2"
              >
                <PixelText variant="title">{h.symbol}</PixelText>
                {h.holdDays !== null ? <PixelText variant="small">{`held ${h.holdDays} days`}</PixelText> : null}
                {h.isStable ? (
                  <PixelChip label="STABLE · ALWAYS HIDDEN" />
                ) : (
                  <PixelToggle label={h.symbol} onChange={() => flip(h.token)} value={!isOff(h.token)} />
                )}
              </View>
            </PixelPanel>
          ))}
        </ScrollView>

        <View className="gap-3">
          {save.isError ? (
            <PixelToast
              text={save.error instanceof Error ? save.error.message : 'Something went wrong.'}
              title="CAN'T SAVE"
              tone="danger"
            />
          ) : null}
          {failed ? (
            <>
              <PixelButton
                label="RETRY"
                loading={holdings.isFetching}
                onPress={() => void holdings.refetch()}
                size="lg"
              />
              <PixelButton label="SKIP FOR NOW" onPress={skip} variant="ghost" />
            </>
          ) : (
            <PixelButton
              disabled={holdings.isPending}
              label={save.isError ? 'TRY AGAIN' : 'CONTINUE'}
              loading={save.isPending}
              onPress={onContinue}
              size="lg"
            />
          )}
        </View>
      </View>
    </NightSky>
  )
}
