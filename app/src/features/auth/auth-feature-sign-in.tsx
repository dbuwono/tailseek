import type { SignInInput, VerifyResponse } from '@tailseek/sdk'
import { useMutation } from '@tanstack/react-query'
import { ScrollView, View } from 'react-native'

import { apiFetch } from '@/features/auth/data-access/api-fetch'
import { hasPicked, newSession, useSession } from '@/features/auth/data-access/session-provider'
import { describeSignInError, WrongAccountError } from '@/features/auth/util/sign-in-error'
import { serializeSignInOutput } from '@/features/auth/util/serialize-sign-in-output'
import { useWallet } from '@/features/core/data-access/use-wallet'
import { ellipsify } from '@/features/core/util/ellipsify'
import { OnboardFooter, OnboardHeader, OnboardIcon, OnboardTitle } from '@/features/auth/ui/onboard-parts'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsNotice } from '@/features/ui/ui/ts-notice'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_CARD_SHADOW, TS_GUTTER } from '@/features/ui/util/ts-colors'

/**
 * Server-issued Sign-In With Solana: the backend writes the message (`/auth/nonce`), the wallet signs it, the backend
 * checks it (`/auth/verify`) and returns a session token.
 */
function useServerSignIn() {
  const { account, signIn } = useWallet()
  const { setSession } = useSession()
  return useMutation({
    mutationFn: async () => {
      if (!account) throw new Error('Connect a wallet first.')
      const { signInInput } = await apiFetch<{ signInInput: SignInInput }>('/auth/nonce', {
        body: { address: account.address },
      })
      const output = await signIn(signInInput)
      if (output.address !== account.address) throw new WrongAccountError()
      const { profile, token } = await apiFetch<VerifyResponse>('/auth/verify', {
        body: { signInInput, signInOutput: serializeSignInOutput(output) },
      })
      setSession(newSession(account.address, token, profile))
    },
  })
}

function Fact({ label, top, value }: { label: string; top?: boolean; value: string }) {
  return (
    <View
      style={{
        alignItems: 'center',
        borderTopColor: TS.line,
        borderTopWidth: top ? 0 : 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        minHeight: 44,
      }}
    >
      <TsText className="text-ts-text-2">{label}</TsText>
      <TsText className="font-inter-semibold">{value}</TsText>
    </View>
  )
}

/** After connect: one signature proves the wallet is yours. It costs nothing and sends nothing. */
export function AuthFeatureSignIn() {
  const { account } = useWallet()
  const { signOut } = useSession()
  const signIn = useServerSignIn()
  const problem = signIn.error ? describeSignInError(signIn.error) : null
  // A wallet this device has onboarded goes straight in after the signature, so there are no further steps to show.
  const first = !account || !hasPicked(account.address)
  const useAnother = () => void signOut().catch(() => undefined)

  return (
    <TsScreen>
      <OnboardHeader backDisabled={signIn.isPending} onBack={useAnother} step={1} total={first ? 4 : 1} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 16, paddingHorizontal: TS_GUTTER, paddingTop: 24 }}
        style={{ flex: 1 }}
      >
        <OnboardTitle sub="Sign one free message. Nothing is sent." title="Prove it's you" />

        {account ? (
          <View
            accessibilityLabel={`Connected wallet ${ellipsify(account.address, 4)}`}
            accessible
            style={{
              alignItems: 'center',
              alignSelf: 'flex-start',
              backgroundColor: TS.fill,
              borderRadius: 20,
              flexDirection: 'row',
              gap: 8,
              height: 40,
              marginTop: 20,
              paddingLeft: 8,
              paddingRight: 14,
            }}
          >
            <TsAvatar address={account.address} size={24} />
            <TsText className="font-inter-semibold" style={{ lineHeight: 20 }}>
              {ellipsify(account.address, 4)}
            </TsText>
            <View style={{ backgroundColor: TS.up, borderRadius: 3, height: 6, width: 6 }} />
            <TsText className="text-ts-text-2" style={{ fontSize: 14, lineHeight: 20 }}>
              Connected
            </TsText>
          </View>
        ) : null}

        <View
          style={{
            backgroundColor: TS.surface,
            borderColor: TS.line,
            borderRadius: 16,
            borderWidth: 1,
            boxShadow: TS_CARD_SHADOW,
            marginTop: 24,
            paddingBottom: 4,
            paddingHorizontal: 16,
            paddingTop: 16,
          }}
        >
          <TsText variant="meta">You sign</TsText>
          <TsText style={{ marginBottom: 14, marginTop: 4 }}>A message that signs you in to Tailseek.</TsText>
          <Fact label="Network fee" value="Free" />
          <Fact label="Sends" value="Nothing" />
        </View>

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <OnboardIcon color={TS.text2} name="shield" size={16} />
          <TsText variant="meta">Signing can&apos;t move funds.</TsText>
        </View>
      </ScrollView>

      <OnboardFooter
        primary={{
          disabled: signIn.isPending,
          label: signIn.isPending ? 'Signing…' : signIn.isError ? 'Try again' : 'Sign in',
          onPress: () => signIn.mutate(),
        }}
        secondary={{ disabled: signIn.isPending, label: 'Use another wallet', onPress: useAnother }}
      >
        {problem ? <TsNotice text={problem.text} title={problem.title} /> : null}
      </OnboardFooter>
    </TsScreen>
  )
}
