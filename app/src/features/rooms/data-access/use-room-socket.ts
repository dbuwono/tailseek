import {
  isInside,
  type Aggregates,
  type JoinResponse,
  type VisibleMember,
  type WsClientMessage,
  type WsServerMessage,
} from '@tailseek/sdk'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { joinWithFix } from '@/features/discover/data-access/join-with-fix'
import { type SharedFix, useSharedFix } from '@/features/discover/data-access/use-public-rooms'
import { backoffMs } from '@/features/rooms/util/radar'

const HEARTBEAT_MS = 30_000
const SESSION_EXPIRED = 4001

export type SocketStatus = 'connecting' | 'open' | 'closed'
export type Pins = Record<string, { dxM: number; dyM: number }>

/** `ended`: why the room is gone for this screen ('outside' or 'closed'), null while you are in it. */
export type RoomState = {
  aggregates: Aggregates
  ended: 'outside' | 'closed' | null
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
 * `['room', id]`), keeps pins and the Room Pulse, sends the heartbeat, reconnects with backoff, and rejoins once when
 * the server timed this member out while it is still inside.
 */
export function useRoomSocket(roomId: string): { room: RoomState; send: (msg: WsClientMessage) => void } {
  const client = useQueryClient()
  const { authFetch, session, setSession } = useSession()
  const token = session?.token ?? null
  const { data } = useQuery<JoinResponse>({
    enabled: false,
    queryFn: () => Promise.reject(new Error('The room is filled by joining.')),
    queryKey: ['room', roomId],
  })
  const [pins, setPins] = useState<Pins>({})
  const [status, setStatus] = useState<SocketStatus>('connecting')
  const [ended, setEnded] = useState<RoomState['ended']>(null)
  const socket = useRef<WebSocket | null>(null)
  const sharedFix = useSharedFix()
  const latest = useRef({ authFetch, fix: sharedFix, session, setSession })
  useEffect(() => {
    latest.current = { authFetch, fix: sharedFix, session, setSession }
  })
  const present = data !== undefined

  const send = useCallback((msg: WsClientMessage) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(msg))
  }, [])

  useEffect(() => {
    if (!token || !present) return
    let stopped = false
    let attempt = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    let beat: ReturnType<typeof setInterval> | undefined
    let rejoining = false

    const cached = () => client.getQueryData<JoinResponse>(['room', roomId])
    const heartbeat = () => {
      const room = cached()?.room
      if (room) send({ inside: insideNow(latest.current.fix, room), roomId, t: 'hb' })
    }
    const end = (reason: 'outside' | 'closed') => {
      stopped = true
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
        if (!stopped) client.setQueryData(['room', roomId], response)
      } catch {
        if (!stopped) end('outside')
      } finally {
        rejoining = false
      }
    }
    const handle = (msg: WsServerMessage) => {
      switch (msg.t) {
        case 'room':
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
        case 'removed': {
          if (msg.roomId !== roomId) break
          const room = cached()?.room
          const inside = room ? insideNow(latest.current.fix, room) : false
          if (msg.reason === 'timeout' && inside) void rejoin()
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
        attempt = 0
        setStatus('open')
        heartbeat()
        beat = setInterval(heartbeat, HEARTBEAT_MS)
      }
      ws.onmessage = (event) => {
        try {
          handle(JSON.parse(String(event.data)) as WsServerMessage)
        } catch {
          return
        }
      }
      ws.onclose = (event) => {
        clearInterval(beat)
        if (socket.current === ws) setStatus('closed')
        if (stopped || socket.current !== ws) return
        if (event.code === SESSION_EXPIRED) {
          latest.current.setSession(null)
          return
        }
        retry = setTimeout(connect, backoffMs(attempt++))
      }
    }
    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      clearInterval(beat)
      const ws = socket.current
      socket.current = null
      ws?.close()
    }
  }, [client, roomId, send, token, present])

  const room: RoomState = {
    aggregates: data?.aggregates ?? NO_AGGREGATES,
    ended,
    members: data?.members ?? [],
    pins,
    status,
  }
  return { room, send }
}
