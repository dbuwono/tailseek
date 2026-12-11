import type { HeartbeatRequest, HeartbeatResponse } from '@tailseek/sdk'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { joinWithFix } from '@/features/discover/data-access/join-with-fix'
import { useSharedFix } from '@/features/discover/data-access/use-public-rooms'
import {
  clearJoined,
  confirmJoined,
  isRestored,
  isRoomScreenOpen,
  readJoined,
} from '@/features/rooms/data-access/joined-store'
import { insideNow } from '@/features/rooms/data-access/use-room-socket'
import { ownedRoom } from '@/features/rooms/util/joined-room'
import { beatStep } from '@/features/rooms/util/presence'
import { isFinalJoinError } from '@/features/rooms/util/socket-message'

const BEAT_MS = 30_000

/** Heartbeat off-screen rooms so the server does not expire a user who is still in the app. */
export function useRoomPresence() {
  const client = useQueryClient()
  const { authFetch, session } = useSession()
  const fix = useSharedFix()
  const token = session?.token
  const latest = useRef({ authFetch, fix, session })
  useEffect(() => {
    latest.current = { authFetch, fix, session }
  })

  useEffect(() => {
    let busy = false
    let live = true
    const drop = (roomId: string) => {
      clearJoined(roomId)
      client.removeQueries({ queryKey: ['room', roomId] })
      void client.invalidateQueries({ queryKey: ['rooms'] })
    }
    const beat = async () => {
      const { authFetch: send, fix: last, session: now } = latest.current
      const room = ownedRoom(readJoined(), now?.address)
      if (busy || !now || !room || AppState.currentState !== 'active' || isRoomScreenOpen(room.id)) return
      busy = true
      try {
        const inside = insideNow(last, room)
        const body: HeartbeatRequest = { inside }
        const { removed } = await send<HeartbeatResponse>(`/rooms/${room.id}/heartbeat`, { body, method: 'POST' })
        if (!live || isRoomScreenOpen(room.id)) return
        const step = beatStep(removed, inside, isRestored(room.id))
        if (step === 'confirm') confirmJoined(room.id)
        else if (step === 'clear') drop(room.id)
        else {
          try {
            const response = await joinWithFix(send, room.id, now.profile.preset)
            if (!live) return
            client.setQueryData(['room', room.id], response)
            void client.invalidateQueries({ queryKey: ['rooms'] })
          } catch (error) {
            if (live && isFinalJoinError(error)) drop(room.id)
          }
        }
      } catch {
      } finally {
        busy = false
      }
    }
    void beat()
    const timer = setInterval(() => void beat(), BEAT_MS)
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void beat()
    })
    return () => {
      live = false
      clearInterval(timer)
      sub.remove()
    }
    // Check restored rooms immediately after sign-in.
  }, [client, token])
}
