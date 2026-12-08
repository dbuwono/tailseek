import type { PriceStream, StreamEvents } from './pulse'

const STREAM_URL = 'wss://stream.coingecko.com/v1'
const IDENTIFIER = JSON.stringify({ channel: 'OnchainSimpleTokenPrice' })
const FIRST_BACKOFF_MS = 1_000
const MAX_BACKOFF_MS = 30_000

type Socket = Pick<WebSocket, 'onopen' | 'onmessage' | 'onclose' | 'send'>
type Options = {
  apiKey: string
  events: StreamEvents
  connect?: (url: string) => Socket
  later?: (run: () => void, ms: number) => void
}

/** A Coingecko message as an object, or null for anything else. */
function parse(data: unknown): Record<string, unknown> | null {
  try {
    const message: unknown = JSON.parse(String(data))
    return message && typeof message === 'object' ? (message as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * One socket to the Coingecko price stream, channel G1 (`OnchainSimpleTokenPrice`), for the Solana tokens of `carry`.
 * It subscribes on open and sends `set_tokens` for the carried tokens on `confirm_subscription`; after that a new list
 * sends only the changes (`set_tokens` and `unset_tokens`). An update `{ c: 'G1', ta, p }` gives the USD price `p` of
 * token `ta`; any other message, and a price that is not a positive number, is dropped. A closed socket reports down
 * and opens again after 1, 2, 4 … 30 s while tokens are carried; a confirm resets the wait. With no token it opens no
 * socket. The URL holds the key, so nothing here logs it.
 */
export function createPriceStream({
  apiKey,
  events,
  connect = (url) => new WebSocket(url),
  later = (run, ms) => void setTimeout(run, ms),
}: Options): PriceStream {
  let wanted: string[] = []
  let carried: string[] | null = null
  let socket: Socket | null = null
  let backoff = FIRST_BACKOFF_MS
  let waiting = false

  const send = (action: 'set_tokens' | 'unset_tokens', tokens: string[]) => {
    if (tokens.length === 0) return
    const data = JSON.stringify({ 'network_id:token_addresses': tokens.map((token) => `solana:${token}`), action })
    socket?.send(JSON.stringify({ command: 'message', identifier: IDENTIFIER, data }))
  }

  function sync() {
    if (carried === null) return
    send(
      'set_tokens',
      wanted.filter((token) => !carried!.includes(token)),
    )
    send(
      'unset_tokens',
      carried.filter((token) => !wanted.includes(token)),
    )
    carried = wanted
  }

  function open() {
    const next = connect(`${STREAM_URL}?x_cg_pro_api_key=${apiKey}`)
    socket = next
    next.onopen = () => next.send(JSON.stringify({ command: 'subscribe', identifier: IDENTIFIER }))
    next.onmessage = ({ data }) => {
      const message = parse(data)
      if (message?.type === 'confirm_subscription') {
        carried = []
        backoff = FIRST_BACKOFF_MS
        sync()
        events.state(true)
      } else if (message?.c === 'G1' && typeof message.ta === 'string' && typeof message.p === 'number') {
        if (Number.isFinite(message.p) && message.p > 0) events.price(message.ta, message.p)
      }
    }
    next.onclose = () => {
      socket = null
      carried = null
      events.state(false)
      if (wanted.length === 0) return
      console.warn(`price stream closed, open again in ${backoff / 1000} s`)
      waiting = true
      later(() => {
        waiting = false
        if (wanted.length > 0) open()
      }, backoff)
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS)
    }
  }

  return {
    carry(tokens) {
      wanted = tokens
      if (socket) sync()
      else if (!waiting && tokens.length > 0) open()
    },
  }
}
