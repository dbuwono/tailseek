import type { WsServerMessage } from '@tailseek/sdk'

export type PulseMessage = Extract<WsServerMessage, { t: 'pulse' }>
/** What the price stream reports: one USD price of one token. */
export type StreamEvents = { price(token: string, usd: number): void }
export type PriceStream = { carry(tokens: string[]): void }
export type Pulse = ReturnType<typeof createPulse>

type Options = {
  openStream: (events: StreamEvents) => PriceStream
  poll: (tokens: string[]) => Promise<Map<string, number>>
  now: () => number
  every: (run: () => Promise<void>, ms: number) => void
}
/**
 * The pulse of one room. `weights` holds the holder count per Shared Bag token, `base` the prices at the last change
 * of the bag or of its priced tokens, and `level` the pulse factor up to that change.
 */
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

/**
 * Room Pulse: the % change of a room's Shared Bag since the room got it. Each holder of a Shared Bag token counts as
 * the same USD amount of that token. Thus the pulse uses only what the room already shows (tokens and holder counts)
 * and public prices: no balance and no USD value of a member. The pulse chains the return of the bag between its
 * changes, so a new Shared Bag, a new holder count or a first price of a token does not move it, and the same bag
 * again changes nothing. A room whose bag empties forgets its pulse, so a later group starts again at 0.
 *
 * A room gets `pulse` at most every 5 seconds, and only when the value changed. Ceiling: a price within 5 seconds of
 * the last pulse shows only with the next price after that. The stream carries the first 100 tracked tokens. Every 30
 * seconds the REST poll prices each tracked token that had no price in the last 25 seconds: a quiet token, a token
 * that the stream refused, a token past the first 100, and all of them while the stream is down or silent. One poll
 * runs at a time. A failure is logged by its message, which names no key and no wallet. A token that no room holds
 * leaves the stream at once, so with no open room the stream costs nothing. Cost: about 9.4 credits per streamed token
 * per hour (measured), so 100 tokens cost about 940 credits an hour.
 */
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
    /** Sets the one consumer of `pulse` messages: the live rooms. */
    listen(next: (message: PulseMessage) => void) {
      listener = next
    },
    /** The last pulse sent to the room, or null when it has none. */
    pct: (roomId: string): number | null => rooms.get(roomId)?.pct ?? null,
    /** Gives the room its Shared Bag as the holder count per token. An empty bag forgets the room. */
    track(roomId: string, weights: Map<string, number>) {
      if (weights.size === 0) return api.untrack(roomId)
      const room = rooms.get(roomId) ?? { level: 1, weights: new Map(), base: new Map(), pct: null, sentAt: -Infinity }
      if (sameBag(room.weights, weights)) return
      rebase(room, weights)
      rooms.set(roomId, room)
      retrack()
    },
    /** Forgets the room and its pulse. */
    untrack(roomId: string) {
      rooms.delete(roomId)
      retrack()
    },
  }
  return api
}
