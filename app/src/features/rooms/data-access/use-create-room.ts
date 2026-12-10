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

/**
 * Takes one fresh high-accuracy fix and creates the room there. The fix is not logged and not in a query key; it goes
 * to the server only as the room centre, and into the in-memory shared fix. The room is kept on this phone, then the
 * QR screen replaces this one. If you go back while the request runs, the room is still saved, but the screen must not
 * jump after it is gone.
 * ponytail: the centre is where you stand; moving it on a map comes later.
 * ponytail: `closesAt` is the phone's clock at send time plus 12 h, so never later than the server's; the create response
 * carries no closesAt, and a skewed phone clock can prune the entry early. Add closesAt to the response to be exact.
 */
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
