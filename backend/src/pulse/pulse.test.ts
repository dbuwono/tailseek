import type { WsServerMessage } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createPulse, type StreamEvents } from './pulse'

/**
 * A pulse on a fake price stream and a fake REST poll. `price` moves the clock to `atMs` and gives one stream price;
 * `runPoll` runs the 30-second poll once and waits for it. `carried` is the last token list given to the stream.
 */
function setup(polled: Record<string, number> = {}) {
  const clock = { now: 0 }
  const carries: string[][] = []
  const polls: string[][] = []
  const sent: WsServerMessage[] = []
  let events: StreamEvents | undefined
  let runPoll: () => Promise<void> = async () => {}
  const pulse = createPulse({
    openStream: (next) => {
      events = next
      return { carry: (tokens) => void carries.push([...tokens]) }
    },
    poll: async (tokens) => {
      polls.push(tokens)
      return new Map(tokens.flatMap((token) => (token in polled ? [[token, polled[token]!] as const] : [])))
    },
    now: () => clock.now,
    every: (run) => void (runPoll = run),
  })
  pulse.listen((message) => void sent.push(message))
  const price = (token: string, usd: number, atMs = clock.now) => {
    clock.now = atMs
    events!.price(token, usd)
  }
  return {
    pulse,
    sent,
    price,
    clock,
    polls,
    stream: () => events!,
    carried: () => carries.at(-1) ?? [],
    runPoll: () => runPoll(),
    pcts: (roomId = 'r') =>
      sent.flatMap((message) => (message.t === 'pulse' && message.roomId === roomId ? [message.pct] : [])),
  }
}

test('a room whose bag rose 3.5% since the room opened gets a pulse of 3.5', () => {
  const t = setup()
  t.pulse.track('r', new Map([['bonk', 3]]))
  t.price('bonk', 100, 0)
  t.price('bonk', 103.5, 5_000)
  expect(t.sent).toEqual([
    { t: 'pulse', roomId: 'r', pct: 0, ts: 0 },
    { t: 'pulse', roomId: 'r', pct: 3.5, ts: 5_000 },
  ])
})

test('two prices 4 s apart give one pulse, and a price 5 s after the first gives the second', () => {
  const t = setup()
  t.pulse.track('r', new Map([['bonk', 3]]))
  t.price('bonk', 100, 0)
  t.price('bonk', 101, 4_000)
  expect(t.pcts()).toEqual([0])
  t.price('bonk', 102, 5_000)
  expect(t.pcts()).toEqual([0, 2])
})

test('each Shared Bag holder counts the same: 3 holders of a token up 10% and 1 of a flat token give 7.5', () => {
  const t = setup()
  t.pulse.track(
    'r',
    new Map([
      ['a', 3],
      ['b', 1],
    ]),
  )
  t.price('a', 1, 0)
  t.price('b', 1, 0)
  t.price('a', 1.1, 5_000)
  expect(t.pcts()).toEqual([0, 7.5])
})

test('a new Shared Bag does not move the pulse: the new tokens count from their price at the change', () => {
  const t = setup()
  t.pulse.track('r', new Map([['a', 1]]))
  t.price('a', 1, 0)
  t.price('a', 1.1, 5_000)
  t.pulse.track(
    'r',
    new Map([
      ['a', 3],
      ['b', 3],
    ]),
  )
  t.price('b', 2, 10_000)
  t.price('a', 1.21, 15_000)
  expect(t.pcts()).toEqual([0, 10, 15.5])
})

test('the stream carries at most 100 tokens, and the REST poll prices the others', async () => {
  const tokens = Array.from({ length: 105 }, (_, i) => `t${i}`)
  const t = setup()
  for (let room = 0; room < 21; room++)
    t.pulse.track(`r${room}`, new Map(tokens.slice(room * 5, room * 5 + 5).map((token) => [token, 3])))
  expect(t.carried()).toEqual(tokens.slice(0, 100))
  for (const token of tokens.slice(0, 100)) t.price(token, 1, 0)
  await t.runPoll()
  expect(t.polls).toEqual([tokens.slice(100)])
})

test('the poll prices each token with no price in the last 25 s, so a quiet, refused or cut-off token still counts', async () => {
  const polled = { busy: 1, quiet: 1 }
  const t = setup(polled)
  t.pulse.track(
    'r',
    new Map([
      ['busy', 3],
      ['quiet', 3],
    ]),
  )
  t.price('busy', 1, 0)
  await t.runPoll()
  t.price('busy', 1, 29_000)
  polled.quiet = 1.2
  t.clock.now = 30_000
  await t.runPoll()
  Object.assign(polled, { busy: 1.2 })
  t.clock.now = 60_000
  await t.runPoll()
  expect(t.polls).toEqual([['quiet'], ['quiet'], ['busy', 'quiet']])
  expect(t.pcts()).toEqual([0, 10, 20])
})

test('a poll that still runs is not started a second time', async () => {
  let answer: (prices: Map<string, number>) => void = () => {}
  let polls = 0
  let runPoll: () => Promise<void> = async () => {}
  const pulse = createPulse({
    openStream: () => ({ carry: () => {} }),
    poll: () => {
      polls++
      return new Promise((resolve) => (answer = resolve))
    },
    now: () => 0,
    every: (run) => void (runPoll = run),
  })
  pulse.track('r', new Map([['a', 3]]))
  const first = runPoll()
  await runPoll()
  expect(polls).toBe(1)
  answer(new Map([['a', 1]]))
  await first
  expect(pulse.pct('r')).toBe(0)
})

test('the same Shared Bag again does not move the pulse', () => {
  const t = setup()
  const bag = () =>
    new Map([
      ['a', 1],
      ['b', 1],
    ])
  t.pulse.track('r', bag())
  t.price('a', 1, 0)
  t.price('b', 1, 0)
  t.price('a', 2, 5_000)
  t.pulse.track('r', bag())
  t.price('a', 1, 10_000)
  expect(t.pcts()).toEqual([0, 50, 0])
})

test('a room whose Shared Bag emptied starts again at 0 when a bag comes back', () => {
  const t = setup()
  t.pulse.track('r', new Map([['a', 3]]))
  t.price('a', 1, 0)
  t.price('a', 1.2, 5_000)
  t.pulse.track('r', new Map())
  t.pulse.track('r', new Map([['a', 3]]))
  expect(t.pulse.pct('r')).toBe(null)
  t.price('a', 1.32, 10_000)
  expect(t.pcts()).toEqual([0, 20, 0])
})

test('a listener that throws during a poll is logged, and the poll does not throw', async () => {
  const t = setup({ a: 1 })
  t.pulse.listen(() => {
    throw new Error('send failed')
  })
  t.pulse.track('r', new Map([['a', 3]]))
  await t.runPoll()
})

test('a poll that moves two tokens sends one pulse that counts both', async () => {
  const polled = { a: 1, b: 1 }
  const t = setup(polled)
  t.pulse.track(
    'r',
    new Map([
      ['a', 1],
      ['b', 1],
    ]),
  )
  await t.runPoll()
  Object.assign(polled, { a: 1.1, b: 1.3 })
  t.clock.now = 30_000
  await t.runPoll()
  expect(t.pcts()).toEqual([0, 20])
})

test('untrack of the last room that holds a token drops it from the stream', () => {
  const t = setup()
  t.pulse.track(
    'r1',
    new Map([
      ['a', 3],
      ['b', 3],
    ]),
  )
  t.pulse.track('r2', new Map([['b', 3]]))
  expect(t.carried()).toEqual(['a', 'b'])
  t.pulse.untrack('r1')
  expect(t.carried()).toEqual(['b'])
  t.pulse.track('r2', new Map())
  expect(t.carried()).toEqual([])
})

test('a token tracked again counts from its next price, not from the price before it was dropped', () => {
  const t = setup()
  t.pulse.track('r1', new Map([['a', 3]]))
  t.price('a', 1, 0)
  t.pulse.untrack('r1')
  t.pulse.track('r2', new Map([['a', 3]]))
  t.price('a', 2, 5_000)
  t.price('a', 2.2, 10_000)
  expect(t.pcts('r2')).toEqual([0, 10])
})

test('a failed poll changes nothing and the next poll runs', async () => {
  const t = setup()
  let fail = true
  const pulse = createPulse({
    openStream: () => ({ carry: () => {} }),
    poll: async () => {
      if (fail) throw new Error('HTTP 500')
      return new Map([['a', 1]])
    },
    now: () => 0,
    every: (run) => void (t.runPoll = run),
  })
  const sent: unknown[] = []
  pulse.listen((message) => void sent.push(message))
  pulse.track('r', new Map([['a', 3]]))
  await t.runPoll()
  fail = false
  await t.runPoll()
  expect(sent).toEqual([{ t: 'pulse', roomId: 'r', pct: 0, ts: 0 }])
})

test('a new holder count does not move the pulse', () => {
  const t = setup()
  t.pulse.track(
    'r',
    new Map([
      ['a', 1],
      ['b', 1],
    ]),
  )
  t.price('a', 1, 0)
  t.price('b', 1, 0)
  t.price('a', 1.2, 5_000)
  t.pulse.track(
    'r',
    new Map([
      ['a', 1],
      ['b', 3],
    ]),
  )
  t.price('b', 1, 10_000)
  expect(t.pcts()).toEqual([0, 10])
  expect(t.pulse.pct('r')).toBe(10)
})

test('a price of a token that no room holds is dropped, also when a room takes the token later', () => {
  const t = setup()
  t.pulse.track('r1', new Map([['a', 3]]))
  t.pulse.untrack('r1')
  t.price('a', 1, 0)
  t.pulse.track('r2', new Map([['a', 3]]))
  t.price('a', 2, 5_000)
  t.price('a', 2.2, 10_000)
  expect(t.pcts('r2')).toEqual([0, 10])
})

test('a room whose Shared Bag emptied has no pulse value', () => {
  const t = setup()
  t.pulse.track('r', new Map([['a', 3]]))
  t.price('a', 1, 0)
  expect(t.pulse.pct('r')).toBe(0)
  t.pulse.track('r', new Map())
  expect(t.pulse.pct('r')).toBe(null)
})

test('a room with no priced token gets no pulse', () => {
  const t = setup()
  t.pulse.track('r', new Map([['a', 3]]))
  t.pulse.track('empty', new Map())
  t.pulse.track('unpriced', new Map([['b', 3]]))
  t.price('a', 1, 0)
  expect(t.sent.map((message) => message.t === 'pulse' && message.roomId)).toEqual(['r'])
})
