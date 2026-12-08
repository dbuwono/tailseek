import type { SignInInput, VerifyResponse } from '@tailseek/sdk'
import { useMutation } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError, apiFetch } from '@/features/auth/data-access/api-fetch'
import { newSession, useSession } from '@/features/auth/data-access/session-provider'
import { serializeSignInOutput } from '@/features/auth/util/serialize-sign-in-output'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { TaliIcon } from '@/features/pixel/ui/pixel-art'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelToast } from '@/features/pixel/ui/pixel-toast'
import { PX } from '@/features/pixel/util/pixel-colors'
import { isWalletConnectionCanceled } from '@/features/wallet/ui/wallet-ui-connect-button'
import { ellipsify } from '@/features/wallet/util/ellipsify'

class WrongAccountError extends Error {
  readonly address: string

  constructor(address: string) {
    super('The wallet signed with another account.')
    this.address = address
  }
}

/** What went wrong, in words a user can act on. */
function describe(error: unknown): { text: string; title: string } {
  if (isWalletConnectionCanceled(error)) return { text: 'Sign when you are ready.', title: 'YOU CLOSED THE WALLET' }
  if (error instanceof WrongAccountError)
    return {
      text: `Your wallet switched to ${ellipsify(error.address, 4)}. Sign in with it, or pick the other account in your wallet.`,
      title: 'ANOTHER ACCOUNT SIGNED',
    }
  if (error instanceof ApiError) {
    if (error.code === 'network') return { text: error.message, title: 'OFFLINE' }
    if (error.code === 'nonce_expired' || error.code === 'nonce_used')
      return { text: 'That took a while. Sign again.', title: 'REQUEST TIMED OUT' }
    if (error.code === 'bad_signature')
      return { text: 'The signature did not match. Sign again.', title: "CAN'T VERIFY" }
    return { text: error.message, title: "CAN'T SIGN IN" }
  }
  return { text: error instanceof Error ? error.message : 'Something went wrong. Try again.', title: "CAN'T SIGN IN" }
}

/**
 * Server-issued Sign-In With Solana: the backend writes the message (`/auth/nonce`), the wallet signs it, the backend
 * checks it (`/auth/verify`) and returns a session token.
 */
function useServerSignIn() {
  const { account, signIn } = useMobileWallet()
  const { setSession } = useSession()
  return useMutation({
    mutationFn: async () => {
      if (!account) throw new Error('Connect a wallet first.')
      const { signInInput } = await apiFetch<{ signInInput: SignInInput }>('/auth/nonce', {
        body: { address: account.address },
      })
      const output = await signIn(signInInput)
      if (output.account.address !== account.address) throw new WrongAccountError(output.account.address)
      const { profile, token } = await apiFetch<VerifyResponse>('/auth/verify', {
        body: { signInInput, signInOutput: serializeSignInOutput(output) },
      })
      setSession(newSession(account.address, token, profile))
    },
  })
}

/** After connect: one signature proves the wallet is yours. It costs nothing and sends nothing. */
export function AuthFeatureSignIn() {
  const { account } = useMobileWallet()
  const { signOut } = useSession()
  const signIn = useServerSignIn()
  const insets = useSafeAreaInsets()
  const problem = signIn.error ? describe(signIn.error) : null

  return (
    <NightSky>
      <View
        className="flex-1 justify-between px-4"
        style={{ paddingBottom: insets.bottom + 16, paddingTop: insets.top + 48 }}
      >
        <View className="items-center gap-5">
          <View style={{ filter: `drop-shadow(0 0 14px ${PX.orange}99)` }}>
            <TaliIcon size={120} />
          </View>
          <PixelText className="text-center text-xl" variant="title">
            {"PROVE IT'S YOU"}
          </PixelText>
          <PixelText className="text-center">
            Sign one message so we know this wallet is yours. It costs nothing and sends nothing.
          </PixelText>
          {account ? (
            <View style={{ alignSelf: 'center' }}>
              <PixelChip label={ellipsify(account.address, 4)} tone="violet" />
            </View>
          ) : null}
        </View>

        <View className="gap-4">
          {problem ? <PixelToast text={problem.text} title={problem.title} tone="danger" /> : null}
          <PixelButton
            label={signIn.isError ? 'TRY AGAIN' : 'SIGN IN'}
            loading={signIn.isPending}
            onPress={() => signIn.mutate()}
            size="lg"
          />
          <PixelButton
            disabled={signIn.isPending}
            label="USE ANOTHER WALLET"
            onPress={() => void signOut().catch(() => undefined)}
            variant="ghost"
          />
        </View>
      </View>
    </NightSky>
  )
}
