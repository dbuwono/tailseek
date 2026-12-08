import type { JoinRequest, JoinResponse, Preset } from '@tailseek/sdk'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import * as Location from 'expo-location'
import { useRouter } from 'expo-router'

import { useSession } from '@/features/auth/data-access/session-provider'
import { FixTimeoutError, joinFailureMessage } from '@/features/discover/util/join-failure-message'

const FIX_TIMEOUT_MS = 15_000

/**
 * Takes one fresh high-accuracy fix and sends it in the join request, nowhere else: it is not logged, kept in state
 * or put in a query key. The preset is for this join only; the profile is not touched.
 */
export function useJoinRoom(roomId: string) {
  const { authFetch } = useSession()
  const client = useQueryClient()
  const router = useRouter()
  const join = useMutation({
    mutationFn: async (preset: Preset) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const { coords, mocked } = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new FixTimeoutError()), FIX_TIMEOUT_MS)
        }),
      ]).finally(() => clearTimeout(timer))
      const body: JoinRequest = {
        accuracyM: coords.accuracy ?? 9999,
        lat: coords.latitude,
        lng: coords.longitude,
        mocked: !!mocked,
        preset,
      }
      return authFetch<JoinResponse>(`/rooms/${roomId}/join`, { body })
    },
    onSuccess: (response) => {
      client.setQueryData(['room', roomId], response)
      void client.invalidateQueries({ queryKey: ['rooms'] })
      router.push({ params: { id: roomId }, pathname: '/room/[id]' })
    },
  })
  return { ...join, errorMessage: join.isError ? joinFailureMessage(join.error) : null }
}
