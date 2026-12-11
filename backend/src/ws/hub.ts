import { WS_CLOSE, type WsClientMessage, type WsServerMessage } from '@tailseek/sdk'
import type { ServerWebSocket, WebSocketHandler } from 'bun'

export type SocketData = { profileId: string; expiresAt: number }
export type Hub = ReturnType<typeof createHub>
type Handlers = { message(profileId: string, message: WsClientMessage): void; open(profileId: string): void }

const MAX_MESSAGE_BYTES = 1024
const MAX_SOCKETS_PER_PROFILE = 3
const MAX_MESSAGES_PER_SECOND = 20

const isCoordinate = (value: unknown, limit: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit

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

/** Track membership by heartbeat so a socket reconnect does not remove someone from the room. */
export function createHub({ now = Date.now }: { now?: () => number } = {}) {
  const sockets = new Map<string, Set<ServerWebSocket<SocketData>>>()
  const budgets = new WeakMap<ServerWebSocket<SocketData>, { start: number; count: number }>()
  let handlers: Handlers = { message: () => {}, open: () => {} }

  function overBudget(ws: ServerWebSocket<SocketData>, at: number): boolean {
    const budget = budgets.get(ws) ?? { start: at, count: 0 }
    if (at - budget.start >= 1000) Object.assign(budget, { start: at, count: 0 })
    budget.count++
    budgets.set(ws, budget)
    return budget.count > MAX_MESSAGES_PER_SECOND
  }

  const websocket: WebSocketHandler<SocketData> = {
    maxPayloadLength: MAX_MESSAGE_BYTES,
    open(ws) {
      const own = sockets.get(ws.data.profileId) ?? new Set()
      sockets.set(ws.data.profileId, own.add(ws))
      if (own.size > MAX_SOCKETS_PER_PROFILE) {
        const oldest = own.values().next().value!
        own.delete(oldest)
        oldest.close(WS_CLOSE.replaced, 'replaced')
      }
      handlers.open(ws.data.profileId)
    },
    close(ws) {
      const own = sockets.get(ws.data.profileId)
      own?.delete(ws)
      if (own?.size === 0) sockets.delete(ws.data.profileId)
    },
    message(ws, raw) {
      const at = now()
      if (at >= ws.data.expiresAt) return ws.close(WS_CLOSE.sessionExpired, 'session_expired')
      if (overBudget(ws, at)) return ws.close(WS_CLOSE.rateLimited, 'rate_limited')
      const message = parse(raw)
      if (message) handlers.message(ws.data.profileId, message)
    },
  }

  return {
    websocket,
    listen(next: Handlers) {
      handlers = next
    },
    /** Closes every socket of a profile that no longer exists with `sessionExpired`, so the app signs in again. */
    drop(profileId: string) {
      for (const ws of sockets.get(profileId) ?? []) ws.close(WS_CLOSE.sessionExpired, 'session_expired')
    },
    /** Close expired sockets before delivery so an idle session cannot receive private messages. */
    send(profileId: string, message: WsServerMessage) {
      const own = sockets.get(profileId)
      if (!own) return
      const text = JSON.stringify(message)
      const at = now()
      for (const ws of own)
        if (at >= ws.data.expiresAt) ws.close(WS_CLOSE.sessionExpired, 'session_expired')
        else ws.send(text)
    },
  }
}
