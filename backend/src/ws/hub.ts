import type { WsClientMessage, WsServerMessage } from '@tailseek/sdk'
import type { ServerWebSocket, WebSocketHandler } from 'bun'

export type SocketData = { profileId: string }
export type Hub = ReturnType<typeof createHub>
type Listener = (profileId: string, message: WsClientMessage) => void

const MAX_MESSAGE_BYTES = 1024

const isCoordinate = (value: unknown, limit: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit

/** Checks a client message at the trust boundary. Anything else is null and the hub drops it. */
function parse(raw: string | Buffer): WsClientMessage | null {
  let message: unknown
  try {
    message = JSON.parse(String(raw))
  } catch {
    return null
  }
  if (!message || typeof message !== 'object') return null
  const { t, roomId, inside, lat, lng } = message as Record<string, unknown>
  if (typeof roomId !== 'string') return null
  if (t === 'hb' && typeof inside === 'boolean') return { t, roomId, inside }
  if (t === 'pos' && isCoordinate(lat, 90) && isCoordinate(lng, 180)) return { t, roomId, lat, lng }
  return null
}

/**
 * The open sockets per profile. One profile can have several sockets, for example after a reconnect, and each gets
 * every message. A socket close does not remove a room member: presence is the heartbeat (spec section 5.7).
 */
export function createHub() {
  const sockets = new Map<string, Set<ServerWebSocket<SocketData>>>()
  let listener: Listener = () => {}

  const websocket: WebSocketHandler<SocketData> = {
    maxPayloadLength: MAX_MESSAGE_BYTES,
    open(ws) {
      const own = sockets.get(ws.data.profileId) ?? new Set()
      sockets.set(ws.data.profileId, own.add(ws))
    },
    close(ws) {
      const own = sockets.get(ws.data.profileId)
      own?.delete(ws)
      if (own?.size === 0) sockets.delete(ws.data.profileId)
    },
    message(ws, raw) {
      const message = parse(raw)
      if (message) listener(ws.data.profileId, message)
    },
  }

  return {
    websocket,
    listen(next: Listener) {
      listener = next
    },
    send(profileId: string, message: WsServerMessage) {
      const own = sockets.get(profileId)
      if (!own) return
      const text = JSON.stringify(message)
      for (const ws of own) ws.send(text)
    },
  }
}
