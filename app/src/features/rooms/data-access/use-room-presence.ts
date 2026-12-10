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

/**
 * Presence for the room you are in while its room screen is closed (spec 5.2: a heartbeat every 30 s while the app is
 * in the foreground). Without it the server dropped you after 5 minutes on the map while the app still said "You're
 * in". It beats at once on start and on every return to the foreground, so a room restored from storage is confirmed
 * or cleared before the map claims it. An open room screen beats over its socket, so this skips that room.
 * ponytail: `inside` uses the last shared fix, which only Discover and the room screen refresh; watch the position
 * here too if a walk-out must end the membership while you sit on another tab.
 */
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
        // Offline or a server error: the next beat tries again; the server keeps you for 5 minutes.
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
    // A new session (sign-in) beats at once, so a restored room is checked before the map claims it.
  }, [client, token])
}
