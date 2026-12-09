import {
  isInside,
  type RoomWave,
  type Aggregates,
  type JoinResponse,
  type Quest,
  type VisibleMember,
  type WsClientMessage,
  type WsServerMessage,
} from '@tailseek/sdk'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { API_URL, ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { type HandshakeData, keepComplete } from '@/features/rooms/data-access/use-handshake'
import { joinWithFix } from '@/features/discover/data-access/join-with-fix'
import { FixUnavailableError } from '@/features/discover/util/join-failure-message'
import { type SharedFix, useSharedFix } from '@/features/discover/data-access/use-public-rooms'
import { clearJoined, isRestored } from '@/features/rooms/data-access/joined-store'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { walkedOut } from '@/features/rooms/util/presence'
import { backoffMs } from '@/features/rooms/util/radar'
import { applyQuest } from '@/features/rooms/util/quests'
import { applyAccepted, applyWave } from '@/features/rooms/util/waves'

const HEARTBEAT_MS = 30_000
const SESSION_EXPIRED = 4001
const REPLACED = 4002
const STABLE_MS = 5000
const FINAL_JOIN_ERRORS = [
  'outside_radius',
  'room_closed',
  'mocked_location',
  'coarse_location',
  'not_found',
  'forbidden',
]

/** A rejoin failure that retrying cannot fix; network, 5xx and a fix timeout are not. */
function isFinalJoinError(error: unknown): boolean {
  return error instanceof FixUnavailableError || (error instanceof ApiError && FINAL_JOIN_ERRORS.includes(error.code))
}

/** Keeps only the pins of members that are still visible with the pin on. */
function prunePins(pins: Pins, members: VisibleMember[]): Pins {
  const kept = Object.entries(pins).filter(([address]) =>
    members.some((m) => m.address === address && m.pinOn === true),
  )
  return Object.fromEntries(kept)
}

export type SocketStatus = 'connecting' | 'open' | 'closed'
export type Pins = Record<string, { dxM: number; dyM: number }>

/** `ended`: why the room is gone for this screen ('outside' or 'closed'), null while you are in it. */
export type RoomState = {
  aggregates: Aggregates
  ended: 'outside' | 'closed' | 'restored' | null
  /** A restored room that the server has not confirmed yet. */
  loading: boolean
  members: VisibleMember[]
  pins: Pins
  status: SocketStatus
}

const NO_AGGREGATES: Aggregates = {
  fearGreed: null,
  ghostCount: 0,
  memberCount: 0,
  pulsePct: null,
  roomPnlPct: null,
  sharedBag: [],
}

/** The `inside` of a heartbeat: the latest shared fix against the room, or true when there is no fix yet. */
function insideNow(fix: SharedFix | null, room: JoinResponse['room']): boolean {
  return fix === null || isInside(fix.fix, { lat: room.lat, lng: room.lng }, room.radiusM, fix.accuracyM)
}

/**
 * The live room over the WebSocket: replaces aggregates and members from `room` messages (also written to
 * `['room', id]`), writes `wave` and `wave_accepted` into `['waves', id]` and `handshake` into `['handshake', waveId]`, `quest` into `['quests', id]`, keeps pins and the Room Pulse, sends the heartbeat, reconnects with backoff, and rejoins once when
 * the server timed this member out while it is still inside.
 */
export function useRoomSocket(
  roomId: string,
  onQuest?: (quest: Quest | undefined, progress: number) => void,
  attempt = 0,
): { room: RoomState; send: (msg: WsClientMessage) => void } {
  const client = useQueryClient()
  const { authFetch, session, setSession } = useSession()
  const token = session?.token ?? null
  const { data } = useJoinedRoom(roomId)
  const [pins, setPins] = useState<Pins>({})
  const [status, setStatus] = useState<SocketStatus>('connecting')
  const [synced, setSynced] = useState(false)
  const [ended, setEnded] = useState<RoomState['ended']>(null)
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
        const response = await joinWithFix(client, latest.current.authFetch, roomId, preset)
        if (!stopped) {
          client.setQueryData(['room', roomId], response)
          setPins({})
        }
      } catch (error) {
        if (!stopped && isFinalJoinError(error)) end('outside')
      } finally {
        rejoining = false
      }
    }
    const applyToWaves = (change: (prev: RoomWave[]) => RoomWave[]) => {
      const prev = client.getQueryData<RoomWave[]>(['waves', roomId])
      if (prev && client.isFetching({ queryKey: ['waves', roomId] }) === 0) {
        client.setQueryData<RoomWave[]>(['waves', roomId], change(prev))
      } else void client.invalidateQueries({ queryKey: ['waves', roomId] })
    }
    const handle = (msg: WsServerMessage) => {
      switch (msg.t) {
        case 'room':
          setSynced(true)
          setPins((prev) => prunePins(prev, msg.members))
          client.setQueryData<JoinResponse>(
            ['room', roomId],
            (prev) => prev && { ...prev, aggregates: msg.aggregates, members: msg.members },
          )
          break
        case 'pulse':
          if (msg.roomId === roomId) {
            client.setQueryData<JoinResponse>(
              ['room', roomId],
              (prev) => prev && { ...prev, aggregates: { ...prev.aggregates, pulsePct: msg.pct } },
            )
          }
          break
        case 'pin':
          setPins((prev) => ({ ...prev, [msg.address]: { dxM: msg.dxM, dyM: msg.dyM } }))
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
          break
        case 'quest': {
          if (msg.roomId !== roomId) break
          const prev = client.getQueryData<Quest[]>(['quests', roomId])
          if (prev) {
            client.setQueryData<Quest[]>(['quests', roomId], applyQuest(prev, msg.questId, msg.progress))
          } else void client.invalidateQueries({ queryKey: ['quests', roomId] })
          latest.current.onQuest?.(
            prev?.find((q) => q.id === msg.questId),
            msg.progress,
          )
          break
        }
        case 'removed': {
          if (msg.roomId !== roomId) break
          const room = cached()?.room
          const inside = room ? insideNow(latest.current.fix, room) : false
          if (isRestored(roomId)) end('restored')
          else if (msg.reason === 'timeout' && inside) void rejoin()
          else end(msg.reason === 'closed' ? 'closed' : 'outside')
          break
        }
        default:
          break
      }
    }
    const connect = () => {
      setStatus('connecting')
      const ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(token)}`)
      socket.current = ws
      ws.onopen = () => {
        stable = setTimeout(() => (attempt = 0), STABLE_MS)
        setStatus('open')
        heartbeat()
        beat = setInterval(heartbeat, HEARTBEAT_MS)
      }
      ws.onmessage = (event) => {
        let msg: WsServerMessage
        try {
          msg = JSON.parse(String(event.data)) as WsServerMessage
        } catch {
          return
        }
        handle(msg)
      }
      ws.onclose = (event) => {
        clearInterval(beat)
        clearTimeout(stable)
        if (socket.current === ws) setStatus('closed')
        if (stopped || paused || socket.current !== ws) return
        if (event.code === SESSION_EXPIRED) {
          latest.current.setSession(null)
          return
        }
        if (event.code === REPLACED) return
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
  }, [attempt, client, roomId, send, token, present])

  const room: RoomState = {
    aggregates: data?.aggregates ?? NO_AGGREGATES,
    ended,
    loading: present && !synced && !ended && isRestored(roomId),
    members: data?.members ?? [],
    pins,
    status: token ? status : 'closed',
  }
  return { room, send }
}
