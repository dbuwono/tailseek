import {
  type Aggregates,
  isInside,
  type JoinResponse,
  type Quest,
  type RoomWave,
  type VisibleMember,
  WS_CLOSE,
  type WsClientMessage,
} from '@tailseek/sdk'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { joinWithFix } from '@/features/discover/data-access/join-with-fix'
import { type SharedFix, useSharedFix } from '@/features/discover/data-access/use-public-rooms'
import { clearJoined, confirmJoined, holdRoomScreen, isRestored } from '@/features/rooms/data-access/joined-store'
import { editOrInvalidate } from '@/features/rooms/util/edit-or-invalidate'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { type HandshakeData, keepComplete } from '@/features/rooms/util/handshake-confirm'
import { NO_AGGREGATES } from '@/features/rooms/util/joined-room'
import { walkedOut } from '@/features/rooms/util/presence'
import { applyQuest } from '@/features/rooms/util/quests'
import { backoffMs, LAST_STEP } from '@/features/rooms/util/radar'
import {
  applyRoomMessage,
  closeStep,
  isFinalJoinError,
  parseServerMessage,
  removedStep,
  type RoomMessage,
} from '@/features/rooms/util/socket-message'
import { applyAccepted, applyWave } from '@/features/rooms/util/waves'

const HEARTBEAT_MS = 30_000
const STABLE_MS = 5000
/**
 * React Native's OkHttp socket has no read timeout, so a handshake on a dead connection waits until the kernel drops
 * it, about 15 minutes. A socket that is not open after this long is dropped and tried again.
 */
const OPEN_TIMEOUT_MS = 10_000

/** React Native's WebSocket takes headers as a third argument; the DOM typing the app compiles against has no such slot. */
const NativeWebSocket = WebSocket as unknown as new (
  url: string,
  protocols: null,
  options: { headers: Record<string, string> },
) => WebSocket

export type SocketStatus = 'connecting' | 'open' | 'closed'

/**
 * `ended`: why the room is gone for this screen, null while you are in it. `replaced`: another socket of this session
 * took over, so this screen is live no more until it retries.
 */
export type RoomState = {
  aggregates: Aggregates
  ended: 'outside' | 'closed' | 'restored' | null
  /** A restored room that the server has not confirmed yet. */
  loading: boolean
  members: VisibleMember[]
  replaced: boolean
  status: SocketStatus
}

/** The `inside` of a heartbeat: the latest shared fix against the room, or true when there is no fix yet. */
export function insideNow(fix: SharedFix | null, room: JoinResponse['room']): boolean {
  return fix === null || isInside(fix.fix, { lat: room.lat, lng: room.lng }, room.radiusM, fix.accuracyM)
}

/**
 * The live room over the WebSocket, signed in by the `authorization` header: replaces aggregates and members from
 * `room` messages (also written to `['room', id]`), writes `wave` and `wave_accepted` into `['waves', id]`, `handshake`
 * into `['handshake', waveId]` and `quest` into `['quests', id]`, keeps the Room Pulse, sends the heartbeat,
 * reconnects with backoff (from the longest step when rate limited), and rejoins once when the server timed this
 * member out while it is still inside. A frame it cannot parse is dropped. A replaced socket stays closed, also
 * across an app resume, until a new `retryKey` connects again.
 */
export function useRoomSocket(
  roomId: string,
  onQuest?: (quest: Quest | undefined, progress: number) => void,
  retryKey = 0,
): { room: RoomState; send: (msg: WsClientMessage) => void } {
  const client = useQueryClient()
  const { authFetch, session, setSession } = useSession()
  const token = session?.token ?? null
  const { data } = useJoinedRoom(roomId)
  const [status, setStatus] = useState<SocketStatus>('connecting')
  const [synced, setSynced] = useState(false)
  const [ended, setEnded] = useState<RoomState['ended']>(null)
  const [replacedAt, setReplacedAt] = useState<number | null>(null)
  const socket = useRef<WebSocket | null>(null)
  const sharedFix = useSharedFix()
  const latest = useRef({ authFetch, fix: sharedFix, onQuest, session, setSession })
  useEffect(() => {
    latest.current = { authFetch, fix: sharedFix, onQuest, session, setSession }
  })
  const present = data !== undefined
  const beatNow = useRef<() => void>(() => {})
  const wasInside = useRef(true)
  useEffect(() => {
    const room = data?.room
    if (!room) return
    const inside = insideNow(sharedFix, room)
    if (walkedOut(wasInside.current, inside)) beatNow.current()
    wasInside.current = inside
  }, [data?.room, sharedFix])

  useEffect(() => holdRoomScreen(roomId), [roomId])

  const send = useCallback((msg: WsClientMessage) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(msg))
  }, [])

  useEffect(() => {
    if (!token || !present) return
    let stopped = false
    let attempt = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    let stable: ReturnType<typeof setTimeout> | undefined
    let beat: ReturnType<typeof setInterval> | undefined
    let rejoining = false
    let paused = false

    const cached = () => client.getQueryData<JoinResponse>(['room', roomId])
    const heartbeat = () => {
      const room = cached()?.room
      if (room) send({ inside: insideNow(latest.current.fix, room), roomId, t: 'hb' })
    }
    beatNow.current = heartbeat
    const end = (reason: 'outside' | 'closed' | 'restored') => {
      stopped = true
      clearJoined(roomId)
      client.removeQueries({ queryKey: ['room', roomId] })
      void client.invalidateQueries({ queryKey: ['rooms'] })
      setEnded(reason)
      socket.current?.close()
    }
    const rejoin = async () => {
      const room = cached()?.room
      const preset = latest.current.session?.profile.preset
      if (rejoining || !room || !preset) return
      rejoining = true
      try {
        const response = await joinWithFix(latest.current.authFetch, roomId, preset)
        if (!stopped) client.setQueryData(['room', roomId], response)
      } catch (error) {
        if (!stopped && isFinalJoinError(error)) end('outside')
      } finally {
        rejoining = false
      }
    }
    const applyToWaves = (change: (prev: RoomWave[]) => RoomWave[]) =>
      editOrInvalidate(client, ['waves', roomId], change)
    const applyToRoom = (msg: Extract<RoomMessage, { t: 'pulse' | 'room' }>) =>
      client.setQueryData<JoinResponse>(['room', roomId], (prev) => applyRoomMessage(prev, msg))
    const handle = (msg: RoomMessage) => {
      switch (msg.t) {
        case 'room':
          setSynced(true)
          confirmJoined(roomId)
          applyToRoom(msg)
          break
        case 'pulse':
          if (msg.roomId === roomId) applyToRoom(msg)
          break
        case 'wave': {
          const me = latest.current.session?.address ?? ''
          applyToWaves((prev) => applyWave(prev, msg, me))
          break
        }
        case 'wave_accepted': {
          const me = latest.current.session?.address ?? ''
          applyToWaves((prev) => applyAccepted(prev, msg, me))
          break
        }
        case 'handshake':
          client.setQueriesData<HandshakeData | null>({ queryKey: ['handshake'] }, (prev) =>
            prev?.handshakeId === msg.handshakeId ? keepComplete(prev, { ...prev, status: msg.status }) : prev,
          )
          void client.invalidateQueries({ queryKey: ['leaderboard'] })
          // A sealed handshake makes the two "Met": the wave list carries it.
          if (msg.status === 'complete') void client.invalidateQueries({ queryKey: ['waves', roomId] })
          break
        case 'quest': {
          if (msg.roomId !== roomId) break
          const prev = client.getQueryData<Quest[]>(['quests', roomId])
          editOrInvalidate<Quest[]>(client, ['quests', roomId], (quests) =>
            applyQuest(quests, msg.questId, msg.progress),
          )
          latest.current.onQuest?.(
            prev?.find((q) => q.id === msg.questId),
            msg.progress,
          )
          break
        }
        case 'dm':
        case 'dm_read':
          // The chats poll outside a room; in one, a new message refreshes the thread and the inbox at once.
          void client.invalidateQueries({ queryKey: ['dm', latest.current.session?.address] })
          break
        case 'removed': {
          if (msg.roomId !== roomId) break
          const room = cached()?.room
          const step = removedStep({
            inside: room ? insideNow(latest.current.fix, room) : false,
            reason: msg.reason,
            restored: isRestored(roomId),
          })
          if (step === 'rejoin') void rejoin()
          else end(step)
          break
        }
      }
    }
    const connect = () => {
      setStatus('connecting')
      const ws = new NativeWebSocket(`${API_URL.replace(/^http/, 'ws')}/ws`, null, {
        headers: { authorization: `Bearer ${token}` },
      })
      socket.current = ws
      // A socket closed before it opened fires no close event in React Native, so the timeout retries by itself.
      const opening = setTimeout(() => {
        if (socket.current !== ws) return
        socket.current = null
        ws.close()
        retry = setTimeout(connect, backoffMs(attempt++))
      }, OPEN_TIMEOUT_MS)
      ws.onopen = () => {
        clearTimeout(opening)
        if (socket.current !== ws) return ws.close()
        stable = setTimeout(() => (attempt = 0), STABLE_MS)
        setStatus('open')
        heartbeat()
        beat = setInterval(heartbeat, HEARTBEAT_MS)
      }
      ws.onmessage = (event) => {
        const msg = parseServerMessage(event.data)
        if (msg) handle(msg)
      }
      ws.onclose = (event) => {
        clearTimeout(opening)
        // A socket dropped before this one must not stop the timers of the one after it.
        if (socket.current !== ws) return
        clearInterval(beat)
        clearTimeout(stable)
        setStatus('closed')
        if (stopped || paused) return
        const step = closeStep(event.code, WS_CLOSE)
        if (step === 'sign_out') {
          latest.current.setSession(null)
          return
        }
        if (step === 'replaced') {
          stopped = true
          setReplacedAt(retryKey)
          return
        }
        if (step === 'rate_limited') attempt = Math.max(attempt, LAST_STEP)
        retry = setTimeout(connect, backoffMs(attempt++))
      }
    }
    const pause = () => {
      paused = true
      clearTimeout(retry)
      clearInterval(beat)
      clearTimeout(stable)
      const ws = socket.current
      socket.current = null
      setStatus('closed')
      ws?.close()
    }
    const appState = AppState.addEventListener('change', (next) => {
      if (stopped) return
      if (next === 'active' && paused) {
        paused = false
        attempt = 0
        connect()
      } else if (next !== 'active' && !paused) pause()
    })
    if (AppState.currentState === 'active') connect()
    else pause()
    return () => {
      stopped = true
      appState.remove()
      clearTimeout(retry)
      clearInterval(beat)
      clearTimeout(stable)
      const ws = socket.current
      socket.current = null
      ws?.close()
    }
  }, [retryKey, client, roomId, send, token, present])

  const room: RoomState = {
    aggregates: data?.aggregates ?? NO_AGGREGATES,
    ended,
    loading: present && !synced && !ended && isRestored(roomId),
    members: data?.members ?? [],
    replaced: replacedAt === retryKey,
    status: token ? status : 'closed',
  }
  return { room, send }
}
