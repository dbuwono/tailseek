import type { JoinRequest, JoinResponse, Preset } from '@tailseek/sdk'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import * as Location from 'expo-location'
import { useRouter } from 'expo-router'

import { useSession } from '@/features/auth/data-access/session-provider'
import { publishFix } from '@/features/discover/data-access/use-public-rooms'
import { FixTimeoutError, FixUnavailableError, joinFailureMessage } from '@/features/discover/util/join-failure-message'

const FIX_TIMEOUT_MS = 15_000

/**
 * Takes one fresh high-accuracy fix and sends it in the join request. It is not logged and not in a query key; it also
 * goes into the in-memory shared fix, so the map agrees with what the server judges. It never leaves the phone
 * otherwise. The preset you join with becomes your default (the server saves it), so the session profile follows.
 * `onJoined` runs before the room screen opens.
 */
export function useJoinRoom(roomId: string, onJoined: () => void) {
  const { authFetch, session, setSession } = useSession()
  const client = useQueryClient()
  const router = useRouter()
  const join = useMutation({
    mutationFn: async (preset: Preset) => {
      if (!(await Location.getForegroundPermissionsAsync()).granted) throw new FixUnavailableError()
      const at = Date.now()
      let timer: ReturnType<typeof setTimeout> | undefined
      const { coords, mocked } = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new FixTimeoutError()), FIX_TIMEOUT_MS)
        }),
      ]).finally(() => clearTimeout(timer))
      const accuracyM = coords.accuracy ?? 9999
      publishFix(client, { accuracyM, at, fix: { lat: coords.latitude, lng: coords.longitude } })
      const body: JoinRequest = { accuracyM, lat: coords.latitude, lng: coords.longitude, mocked: !!mocked, preset }
      return authFetch<JoinResponse>(`/rooms/${roomId}/join`, { body })
    },
    onSuccess: (response, preset) => {
      if (session) setSession({ ...session, profile: { ...session.profile, preset } })
      client.setQueryData(['room', roomId], response)
      void client.invalidateQueries({ queryKey: ['rooms'] })
      onJoined()
      router.push({ params: { id: roomId }, pathname: '/room/[id]' })
    },
  })
  return {
    ...join,
    errorMessage: join.isError ? joinFailureMessage(join.error) : null,
    locationOff: join.error instanceof FixUnavailableError,
  }
}
