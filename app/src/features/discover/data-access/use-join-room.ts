import type { Preset } from '@tailseek/sdk'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'

import { useSession } from '@/features/auth/data-access/session-provider'
import { joinWithFix } from '@/features/discover/data-access/join-with-fix'
import { saveJoined } from '@/features/rooms/data-access/joined-store'
import { FixUnavailableError, joinFailureMessage } from '@/features/discover/util/join-failure-message'

/**
 * Joins with a fresh fix (see `joinWithFix`). The preset you join with becomes your default (the server saves it), so the session profile follows.
 * `onJoined` runs before the room screen opens.
 */
export function useJoinRoom(roomId: string, onJoined: () => void) {
  const { authFetch, session, setSession } = useSession()
  const client = useQueryClient()
  const router = useRouter()
  const join = useMutation({
    mutationFn: (preset: Preset) => joinWithFix(client, authFetch, roomId, preset),
    onSuccess: (response, preset) => {
      if (session) setSession({ ...session, profile: { ...session.profile, preset } })
      if (session) saveJoined(session.address, response.room)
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
