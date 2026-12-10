import { expect, spyOn, test } from 'bun:test'

import { createPriceStream } from './stream'

const IDENTIFIER = JSON.stringify({ channel: 'OnchainSimpleTokenPrice' })

/** A socket that records what the stream sends; `emit` gives it a message from CoinGecko. */
class FakeSocket {
  sent: unknown[] = []
  closed = false
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  constructor(
    readonly url: string,
    readonly headers: Record<string, string>,
  ) {}
  send(text: string) {
    this.sent.push(JSON.parse(text))
  }
  close() {
    this.closed = true
  }
  emit(message: unknown) {
    this.onmessage?.({ data: typeof message === 'string' ? message : JSON.stringify(message) })
  }
}

const tokensMessage = (action: string, tokens: string[]) => ({
  command: 'message',
  identifier: IDENTIFIER,
  data: JSON.stringify({ 'network_id:token_addresses': tokens.map((token) => `solana:${token}`), action }),
})

/**
 * A stream on fake sockets and a clock the test moves. `waits` holds the delay of each reconnect; `wake` runs the
 * oldest waiting reconnect; `check` runs the silence check once.
 */
function setup() {
  const clock = { now: 0 }
  const sockets: FakeSocket[] = []
  const prices: [string, number][] = []
  const waits: number[] = []
  const timers: (() => void)[] = []
  let check = () => {}
  const stream = createPriceStream({
    apiKey: 'test-key',
    events: { price: (token, usd) => void prices.push([token, usd]) },
    connect: (url, headers) => {
      const socket = new FakeSocket(url, headers)
      sockets.push(socket)
      return socket
    },
    later: (run, ms) => {
      waits.push(ms)
      timers.push(run)
    },
    every: (run) => void (check = run),
    now: () => clock.now,
  })
  const socket = () => sockets.at(-1)!
  const confirm = () => {
    socket().onopen?.()
    socket().emit({ type: 'confirm_subscription', identifier: IDENTIFIER })
  }
  return { stream, clock, sockets, socket, confirm, prices, waits, wake: () => timers.shift()!(), check: () => check() }
}

test('the stream sends the key in a header, subscribes channel G1 and sets the carried tokens on the confirm', () => {
  const t = setup()
  t.stream.carry(['a', 'b'])
  expect(t.socket().url).toBe('wss://stream.coingecko.com/v1')
  expect(t.socket().headers).toEqual({ 'x-cg-pro-api-key': 'test-key' })
  t.confirm()
  expect(t.socket().sent).toEqual([
    { command: 'subscribe', identifier: IDENTIFIER },
    tokensMessage('set_tokens', ['a', 'b']),
  ])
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
  t.socket().emit({ code: 4008, message: 'Failed to subscribe to solana:a' })
  t.socket().emit('not json')
  t.socket().emit(null)
  expect(t.prices).toEqual([['a', 1.5]])
})

test('a new carried list sends only the changes, unset_tokens before set_tokens, so a swap never asks for 101', () => {
  const t = setup()
  t.stream.carry(['a', 'b'])
  t.confirm()
  t.stream.carry(['b', 'c'])
  t.stream.carry(['b', 'c'])
  t.stream.carry([])
  expect(t.socket().sent.slice(2)).toEqual([
    tokensMessage('unset_tokens', ['a']),
    tokensMessage('set_tokens', ['c']),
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

test('a closed stream opens again after 1, 2, 4 … 30 s, and only a price resets the wait', () => {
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
  expect(t.waits.at(-1)).toBe(30_000)
  t.wake()
  t.confirm()
  t.socket().emit({ c: 'G1', ta: 'a', p: 1 })
  t.socket().onclose?.()
  expect(t.waits.at(-1)).toBe(1_000)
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

test('a socket silent for 60 s is closed and opened again; the old socket then counts for nothing', () => {
  const t = setup()
  t.stream.carry(['a'])
  t.confirm()
  t.clock.now = 59_000
  t.check()
  t.socket().emit({ type: 'ping', message: 1796754838 })
  t.clock.now = 118_000
  t.check()
  expect(t.socket().closed).toBe(false)
  t.clock.now = 119_000
  t.check()
  const old = t.socket()
  expect(old.closed).toBe(true)
  expect(t.waits).toEqual([1_000])
  old.onclose?.()
  old.emit({ c: 'G1', ta: 'a', p: 1 })
  expect(t.waits).toEqual([1_000])
  expect(t.prices).toEqual([])
  t.wake()
  expect(t.sockets).toHaveLength(2)
})

test('no warning holds the key', () => {
  const warn = spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const t = setup()
    t.stream.carry(['a'])
    t.socket().onclose?.()
    t.wake()
    t.clock.now = 60_000
    t.check()
    expect(warn.mock.calls.length).toBeGreaterThan(1)
    expect(warn.mock.calls.flat().join(' ')).not.toContain('test-key')
  } finally {
    warn.mockRestore()
  }
})

test('a reconnect opens no socket when the carried list emptied while it waited', () => {
  const t = setup()
  t.stream.carry(['a'])
  t.socket().onclose?.()
  t.stream.carry([])
  t.wake()
  expect(t.sockets).toHaveLength(1)
})

test('the silence check does nothing while a reconnect waits', () => {
  const t = setup()
  t.stream.carry(['a'])
  t.socket().onclose?.()
  t.clock.now = 120_000
  t.check()
  expect(t.waits).toEqual([1_000])
  t.wake()
  expect(t.sockets).toHaveLength(2)
})
