import type { WsServerMessage } from '@tailseek/sdk'

export type PulseMessage = Extract<WsServerMessage, { t: 'pulse' }>
export type StreamEvents = { price(token: string, usd: number): void }
export type PriceStream = { carry(tokens: string[]): void }
export type Pulse = ReturnType<typeof createPulse>

type Options = {
  openStream: (events: StreamEvents) => PriceStream
  poll: (tokens: string[]) => Promise<Map<string, number>>
  now: () => number
  every: (run: () => Promise<void>, ms: number) => void
}
type Room = {
  level: number
  weights: Map<string, number>
  base: Map<string, number>
  pct: number | null
  sentAt: number
}

const PULSE_INTERVAL_MS = 5_000
const POLL_INTERVAL_MS = 30_000
const FRESH_MS = POLL_INTERVAL_MS - 5_000
const STREAM_TOKENS = 100
const round2 = (value: number) => Math.round(value * 100) / 100
const sameBag = (a: Map<string, number>, b: Map<string, number>) =>
  a.size === b.size && [...a].every(([token, holders]) => b.get(token) === holders)

/** Weight the pulse by holder count so it uses public prices without reading anyone's balance. */
/** Chain returns across basket changes so membership and first prices cannot move the pulse by themselves. */
export function createPulse({ openStream, poll, now, every }: Options) {
  const rooms = new Map<string, Room>()
  const prices = new Map<string, number>()
  const pricedAt = new Map<string, number>()
  let tracked = new Set<string>()
  let polling = false
  let listener: (message: PulseMessage) => void = () => {}

  function ratio(room: Room): number {
    let weight = 0
    let sum = 0
    for (const [token, base] of room.base) {
      const w = room.weights.get(token) ?? 0
      weight += w
      sum += (w * prices.get(token)!) / base
    }
    return weight > 0 ? sum / weight : 1
  }

  function rebase(room: Room, weights = room.weights) {
    room.level *= ratio(room)
    room.weights = weights
    room.base = new Map(
      [...room.weights.keys()].flatMap((token) => (prices.has(token) ? [[token, prices.get(token)!] as const] : [])),
    )
  }

  function apply(updates: Map<string, number>) {
    const at = now()
    for (const [token, usd] of updates)
      if (tracked.has(token)) {
        prices.set(token, usd)
        pricedAt.set(token, at)
      }
    for (const [roomId, room] of rooms) {
      if ([...room.weights.keys()].some((token) => prices.has(token) && !room.base.has(token))) rebase(room)
      if (room.base.size === 0) continue
      if (at - room.sentAt < PULSE_INTERVAL_MS) continue
      const pct = round2((room.level * ratio(room) - 1) * 100)
      if (pct === room.pct) continue
      Object.assign(room, { pct, sentAt: at })
      listener({ t: 'pulse', roomId, pct, ts: at })
    }
  }

  const stream = openStream({ price: (token, usd) => apply(new Map([[token, usd]])) })

  function retrack() {
    tracked = new Set([...rooms.values()].flatMap((room) => [...room.weights.keys()]))
    for (const token of prices.keys())
      if (!tracked.has(token)) {
        prices.delete(token)
        pricedAt.delete(token)
      }
    stream.carry([...tracked].slice(0, STREAM_TOKENS))
  }

  every(async () => {
    const due = [...tracked].filter((token) => (pricedAt.get(token) ?? -Infinity) <= now() - FRESH_MS)
    if (polling || due.length === 0) return
    polling = true
    try {
      apply(await poll(due))
    } catch (error) {
      console.warn(`pulse poll failed: ${error instanceof Error ? error.message : 'unknown'}`)
    } finally {
      polling = false
    }
  }, POLL_INTERVAL_MS)

  const api = {
    listen(next: (message: PulseMessage) => void) {
      listener = next
    },
    pct: (roomId: string): number | null => rooms.get(roomId)?.pct ?? null,
    track(roomId: string, weights: Map<string, number>) {
      if (weights.size === 0) return api.untrack(roomId)
      const room = rooms.get(roomId) ?? { level: 1, weights: new Map(), base: new Map(), pct: null, sentAt: -Infinity }
      if (sameBag(room.weights, weights)) return
      rebase(room, weights)
      rooms.set(roomId, room)
      retrack()
    },
    untrack(roomId: string) {
      rooms.delete(roomId)
      retrack()
    },
  }
  return api
}
