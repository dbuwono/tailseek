import type { PriceStream, StreamEvents } from './pulse'

const STREAM_URL = 'wss://stream.coingecko.com/v1'
const IDENTIFIER = JSON.stringify({ channel: 'OnchainSimpleTokenPrice' })
const FIRST_BACKOFF_MS = 1_000
const MAX_BACKOFF_MS = 30_000
const SILENT_MS = 60_000

type Socket = Pick<WebSocket, 'onopen' | 'onmessage' | 'onclose' | 'send' | 'close'>
type Options = {
  apiKey: string
  events: StreamEvents
  connect?: (url: string, headers: Record<string, string>) => Socket
  later?: (run: () => void, ms: number) => void
  every?: (run: () => void, ms: number) => void
  now?: () => number
}

/** Bun's WebSocket takes request headers (measured); the DOM type that TypeScript sees knows only protocols. */
const HeaderSocket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => Socket

/** A CoinGecko message as an object, or null for anything else. */
function parse(data: unknown): Record<string, unknown> | null {
  try {
    const message: unknown = JSON.parse(String(data))
    return message && typeof message === 'object' ? (message as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * One socket to the CoinGecko price stream, channel G1 (`OnchainSimpleTokenPrice`), for the Solana tokens of `carry`.
 * The key goes in the `x-cg-pro-api-key` header, never in the URL, and nothing here logs it. The stream subscribes on
 * open and sends `set_tokens` for the carried tokens on `confirm_subscription`; after that a new list sends only the
 * changes, `unset_tokens` first, so a swap at 100 tokens never asks for 101. An update `{ c: 'G1', ta, p }` gives the
 * USD price `p` of token `ta`; any other message, and a price that is not a positive number, is dropped. A refused
 * token (`{ code: 4008 }`) gets no price here; the REST poll of the pulse prices it.
 *
 * A closed socket opens again after 1, 2, 4 … 30 s while tokens are carried; only a price resets the wait, so a server
 * that confirms and then closes does not get a reconnect every second. A socket with no message for 60 s (CoinGecko
 * pings about every 10 s) is closed, and opened again while tokens are carried; the old socket then counts for nothing.
 */
export function createPriceStream({
  apiKey,
  events,
  connect = (url, headers) => new HeaderSocket(url, { headers }),
  later = (run, ms) => void setTimeout(run, ms),
  every = (run, ms) => void setInterval(run, ms),
  now = Date.now,
}: Options): PriceStream {
  let wanted: string[] = []
  let carried: string[] | null = null
  let socket: Socket | null = null
  let backoff = FIRST_BACKOFF_MS
  let waiting = false
  let heardAt = 0

  const send = (action: 'set_tokens' | 'unset_tokens', tokens: string[]) => {
    if (tokens.length === 0) return
    const data = JSON.stringify({ 'network_id:token_addresses': tokens.map((token) => `solana:${token}`), action })
    socket?.send(JSON.stringify({ command: 'message', identifier: IDENTIFIER, data }))
  }

  function sync() {
    if (carried === null) return
    const before = carried
    send(
      'unset_tokens',
      before.filter((token) => !wanted.includes(token)),
    )
    send(
      'set_tokens',
      wanted.filter((token) => !before.includes(token)),
    )
    carried = wanted
  }

  function down(closed: Socket) {
    if (socket !== closed) return
    socket = null
    carried = null
    if (wanted.length === 0) return
    console.warn(`price stream closed, open again in ${backoff / 1000} s`)
    waiting = true
    later(() => {
      waiting = false
      if (wanted.length > 0) open()
    }, backoff)
    backoff = Math.min(backoff * 2, MAX_BACKOFF_MS)
  }

  function open() {
    const next = connect(STREAM_URL, { 'x-cg-pro-api-key': apiKey })
    socket = next
    heardAt = now()
    next.onopen = () => next.send(JSON.stringify({ command: 'subscribe', identifier: IDENTIFIER }))
    next.onmessage = ({ data }) => {
      if (socket !== next) return
      heardAt = now()
      const message = parse(data)
      if (message?.type === 'confirm_subscription') {
        carried = []
        sync()
      } else if (message?.c === 'G1' && typeof message.ta === 'string' && typeof message.p === 'number') {
        if (!Number.isFinite(message.p) || message.p <= 0) return
        backoff = FIRST_BACKOFF_MS
        events.price(message.ta, message.p)
      }
    }
    next.onclose = () => down(next)
  }

  every(() => {
    if (!socket || now() - heardAt < SILENT_MS) return
    console.warn(`price stream silent for ${SILENT_MS / 1000} s, close it`)
    const silent = socket
    silent.close()
    down(silent)
  }, SILENT_MS / 2)

  return {
    carry(tokens) {
      wanted = tokens
      if (socket) sync()
      else if (!waiting && tokens.length > 0) open()
    },
  }
}
