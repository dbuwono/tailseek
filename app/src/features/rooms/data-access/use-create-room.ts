import type { CreateRoomRequest, CreateRoomResponse } from '@tailseek/sdk'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import * as Location from 'expo-location'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef } from 'react'

import { useSession } from '@/features/auth/data-access/session-provider'
import { takeFix } from '@/features/discover/data-access/take-fix'
import { publishFix } from '@/features/discover/data-access/use-public-rooms'
import { saveHosted } from '@/features/rooms/data-access/hosted-store'
import { createRoomErrorMessage } from '@/features/rooms/util/create-room-error'

const ROOM_TTL_MS = 12 * 3_600_000

/** Keep the precise fix out of logs and query keys. */
export function useCreateRoom() {
  const { authFetch } = useSession()
  const client = useQueryClient()
  const router = useRouter()
  const here = useRef(true)
  useFocusEffect(
    useCallback(() => {
      here.current = true
      return () => {
        here.current = false
      }
    }, []),
  )
  const create = useMutation({
    mutationFn: async (input: Pick<CreateRoomRequest, 'description' | 'isPublic' | 'name' | 'radiusM'>) => {
      const closesAt = Date.now() + ROOM_TTL_MS
      const { shared } = await takeFix(Location.Accuracy.High)
      publishFix(shared)
      const body: CreateRoomRequest = { ...input, ...shared.fix }
      return { ...(await authFetch<CreateRoomResponse>('/rooms', { body })), closesAt }
    },
    onSuccess: ({ closesAt, roomId, url }, { isPublic, name }) => {
      saveHosted({ closesAt, isPublic, name, roomId, url })
      void client.invalidateQueries({ queryKey: ['rooms'] })
      if (here.current) router.replace({ params: { id: roomId }, pathname: '/room-qr/[id]' })
    },
  })
  return {
    ...create,
    errorMessage: create.isError ? createRoomErrorMessage(create.error) : null,
  }
}
