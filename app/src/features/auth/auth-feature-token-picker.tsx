import type { HoldingsResponse, MeResponse, PrivacyUpdate, Profile } from '@tailseek/sdk'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError, apiFetch } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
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

const isAuthError = (e: unknown) => e instanceof ApiError && (e.code === 'unauthorized' || e.code === 'session_expired')

/**
 * After sign-in: one switch per token of the wallet. Switched-off tokens, and every stablecoin, go into `hiddenTokens`.
 * The trade scan fills the hold days in the background, so both reads repeat while `metricsStatus` is pending.
 */
export function AuthFeatureTokenPicker() {
  const { session, setSession } = useSession()
  const insets = useSafeAreaInsets()
  // true = the user flipped it, so the switch shows the opposite of what the profile says
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())

  const token = session?.token
  const address = session?.address
  const me = useQuery({
    queryFn: () => apiFetch<MeResponse>('/me', { token }),
    queryKey: ['me', address],
    refetchInterval: (q) => (q.state.data?.metricsStatus === 'pending' ? POLL_MS : false),
    retry: false,
  })
  const pending = me.data?.metricsStatus === 'pending'
  const holdings = useQuery({
    queryFn: () => apiFetch<HoldingsResponse>('/me/holdings', { token }),
    queryKey: ['holdings', address],
    refetchInterval: pending ? POLL_MS : false,
    retry: false,
  })
  const save = useMutation({
    mutationFn: (update: PrivacyUpdate) =>
      apiFetch<{ profile: Profile }>('/me/privacy', { body: update, method: 'PUT', token }),
  })

  const signedOut = [me.error, holdings.error, save.error].some(isAuthError)
  useEffect(() => {
    if (signedOut) setSession(null)
  }, [signedOut, setSession])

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
    const { autoApprove, preset, toggles } = session.profile
    const off = new Set(list.filter((h) => isOff(h.token)).map((h) => h.token))
    save.mutate(
      { autoApprove, hiddenTokens: pickerHiddenTokens(list, off, previous), preset, toggles },
      { onSuccess: ({ profile }) => setSession({ ...session, pickerDone: true, profile }) },
    )
  }
  const skip = () => setSession({ ...session, pickerDone: true })

  const failed = holdings.isError && !isAuthError(holdings.error)
  const saveFailed = save.isError && !isAuthError(save.error)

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
              <PixelText className="text-center">No tokens in this wallet yet. You can pick them later.</PixelText>
            </View>
          ) : null}
          {list.map((h) => (
            <PixelPanel key={h.token}>
              <View className="gap-1 px-3 py-2">
                <PixelText variant="title">{h.symbol}</PixelText>
                {h.holdDays !== null ? <PixelText variant="small">{`held ${h.holdDays} days`}</PixelText> : null}
                {h.isStable ? <PixelChip label="STABLE · ALWAYS HIDDEN" /> : null}
                <PixelToggle
                  label={h.symbol}
                  onChange={() => {
                    if (!h.isStable) flip(h.token)
                  }}
                  value={!h.isStable && !isOff(h.token)}
                />
              </View>
            </PixelPanel>
          ))}
        </ScrollView>

        <View className="gap-3">
          {saveFailed ? (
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
