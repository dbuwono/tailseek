import { expect, test } from 'bun:test'

import { createPriceStream } from './stream'

const IDENTIFIER = JSON.stringify({ channel: 'OnchainSimpleTokenPrice' })

/** A socket that records what the stream sends; `emit` gives it a message from Coingecko. */
class FakeSocket {
  sent: unknown[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  constructor(readonly url: string) {}
  send(text: string) {
    this.sent.push(JSON.parse(text))
  }
  close() {}
  emit(message: unknown) {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) })
  }
}

const tokensMessage = (action: string, tokens: string[]) => ({
  command: 'message',
  identifier: IDENTIFIER,
  data: JSON.stringify({ 'network_id:token_addresses': tokens.map((token) => `solana:${token}`), action }),
})

/** A stream on fake sockets. `waits` holds the delay of each reconnect; `wake` runs the oldest waiting reconnect. */
function setup() {
  const sockets: FakeSocket[] = []
  const prices: [string, number][] = []
  const states: boolean[] = []
  const waits: number[] = []
  const timers: (() => void)[] = []
  const stream = createPriceStream({
    apiKey: 'test-key',
    events: { price: (token, usd) => void prices.push([token, usd]), state: (up) => void states.push(up) },
    connect: (url) => {
      const socket = new FakeSocket(url)
      sockets.push(socket)
      return socket
    },
    later: (run, ms) => {
      waits.push(ms)
      timers.push(run)
    },
  })
  const socket = () => sockets.at(-1)!
  const confirm = () => {
    socket().onopen?.()
    socket().emit({ type: 'confirm_subscription', identifier: IDENTIFIER })
  }
  return { stream, sockets, socket, confirm, prices, states, waits, wake: () => timers.shift()!() }
}

test('the stream subscribes channel G1 and sets the carried tokens once Coingecko confirms', () => {
  const t = setup()
  t.stream.carry(['a', 'b'])
  expect(t.socket().url).toBe('wss://stream.coingecko.com/v1?x_cg_pro_api_key=test-key')
  t.confirm()
  expect(t.socket().sent).toEqual([
    { command: 'subscribe', identifier: IDENTIFIER },
    tokensMessage('set_tokens', ['a', 'b']),
  ])
  expect(t.states).toEqual([true])
})

test('a G1 update gives the token price, and any other message gives nothing', () => {
  const t = setup()
  t.stream.carry(['a'])
  t.confirm()
  t.socket().emit({ c: 'G1', n: 'solana', ta: 'a', p: 1.5, t: 1796753393 })
  t.socket().emit({ c: 'G1', n: 'solana', ta: 'a', p: 'high' })
  t.socket().emit({ c: 'G1', n: 'solana', ta: 'a', p: -1 })
  t.socket().emit({ c: 'G1', n: 'solana', p: 2 })
  t.socket().emit({ code: 2000, message: 'Subscription successful for solana:a' })
  t.socket().emit('not json')
  t.socket().emit(null)
  expect(t.prices).toEqual([['a', 1.5]])
})

test('a new carried list sends only the changes: set_tokens for new tokens, unset_tokens for dropped ones', () => {
  const t = setup()
  t.stream.carry(['a', 'b'])
  t.confirm()
  t.stream.carry(['b', 'c'])
  t.stream.carry(['b', 'c'])
  t.stream.carry([])
  expect(t.socket().sent.slice(2)).toEqual([
    tokensMessage('set_tokens', ['c']),
    tokensMessage('unset_tokens', ['a']),
    tokensMessage('unset_tokens', ['b', 'c']),
  ])
})

test('tokens carried before the confirm go out with the confirm, and none twice', () => {
  const t = setup()
  t.stream.carry(['a'])
  t.socket().onopen?.()
  t.stream.carry(['a', 'b'])
  t.socket().emit({ type: 'confirm_subscription', identifier: IDENTIFIER })
  expect(t.socket().sent).toEqual([
    { command: 'subscribe', identifier: IDENTIFIER },
    tokensMessage('set_tokens', ['a', 'b']),
  ])
})

test('a closed stream reports down and reconnects after 1, 2, 4 … 30 s; a confirm resets the wait', () => {
  const t = setup()
  t.stream.carry(['a'])
  t.confirm()
  for (let i = 0; i < 7; i++) {
    t.socket().onclose?.()
    t.wake()
  }
  expect(t.waits).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000])
  expect(t.sockets).toHaveLength(8)
  t.confirm()
  t.socket().onclose?.()
  expect(t.waits.at(-1)).toBe(1_000)
  expect(t.states).toEqual([true, false, false, false, false, false, false, false, true, false])
  expect(t.socket().sent).toEqual([
    { command: 'subscribe', identifier: IDENTIFIER },
    tokensMessage('set_tokens', ['a']),
  ])
})

test('with no carried token the stream opens no socket and does not reconnect', () => {
  const t = setup()
  t.stream.carry([])
  expect(t.sockets).toHaveLength(0)
  t.stream.carry(['a'])
  t.confirm()
  t.stream.carry([])
  t.socket().onclose?.()
  expect(t.waits).toEqual([])
  t.stream.carry(['b'])
  expect(t.sockets).toHaveLength(2)
})

test('a new carried list while a reconnect waits opens no socket before the wait ends', () => {
  const t = setup()
  t.stream.carry(['a'])
  t.socket().onclose?.()
  t.stream.carry(['a', 'b'])
  expect(t.sockets).toHaveLength(1)
  t.wake()
  t.confirm()
  expect(t.sockets).toHaveLength(2)
  expect(t.socket().sent.at(-1)).toEqual(tokensMessage('set_tokens', ['a', 'b']))
})
