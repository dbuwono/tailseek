import type { CreateRoomRequest, CreateRoomResponse } from '@tailseek/sdk'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import * as Location from 'expo-location'
import { useRouter } from 'expo-router'

import { useSession } from '@/features/auth/data-access/session-provider'
import { publishFix } from '@/features/discover/data-access/use-public-rooms'
import { FixTimeoutError, FixUnavailableError } from '@/features/discover/util/join-failure-message'
import { saveHosted } from '@/features/rooms/data-access/hosted-store'
import { createRoomErrorMessage } from '@/features/rooms/util/create-room-error'

const FIX_TIMEOUT_MS = 15_000
const ROOM_TTL_MS = 12 * 3_600_000

/**
 * Takes one fresh high-accuracy fix and creates the room there. The fix is not logged and not in a query key; it goes
 * to the server only as the room centre, and into the in-memory shared fix. The room is kept on this phone, then the
 * QR screen replaces this one.
 * ponytail: the centre is where you stand; moving it on a map comes later.
 */
export function useCreateRoom() {
  const { authFetch } = useSession()
  const client = useQueryClient()
  const router = useRouter()
  const create = useMutation({
    mutationFn: async (input: Pick<CreateRoomRequest, 'isPublic' | 'name' | 'radiusM'>) => {
      if (!(await Location.getForegroundPermissionsAsync()).granted) throw new FixUnavailableError()
      const at = Date.now()
      let timer: ReturnType<typeof setTimeout> | undefined
      const { coords } = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new FixTimeoutError()), FIX_TIMEOUT_MS)
        }),
      ]).finally(() => clearTimeout(timer))
      const fix = { lat: coords.latitude, lng: coords.longitude }
      publishFix(client, { accuracyM: coords.accuracy ?? 9999, at, fix })
      const body: CreateRoomRequest = { ...input, ...fix }
      return authFetch<CreateRoomResponse>('/rooms', { body })
    },
    onSuccess: ({ roomId, url }, { isPublic, name }) => {
      saveHosted({ closesAt: Date.now() + ROOM_TTL_MS, isPublic, name, roomId, url })
      void client.invalidateQueries({ queryKey: ['rooms'] })
      router.replace({ params: { id: roomId }, pathname: '/room-qr/[id]' })
    },
  })
  return {
    ...create,
    errorMessage: create.isError ? createRoomErrorMessage(create.error) : null,
    locationOff: create.error instanceof FixUnavailableError,
  }
}
