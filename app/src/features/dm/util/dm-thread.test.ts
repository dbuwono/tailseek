import assert from 'node:assert/strict'
import test from 'node:test'

import type { DmMessage } from '@tailseek/sdk'

import {
  chatRows,
  clockTime,
  dayLabel,
  draftOf,
  inboxPreview,
  isClosedCode,
  keepMark,
  newestId,
  outbox,
  sendFailure,
  shouldMark,
  threadPoll,
  withSent,
} from './dm-thread.ts'

const now = new Date(2026, 11, 20, 12)
// Local times, so the days are the same in every time zone the test runs in.
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString()
const msg = (id: number, from: string, when: string, text = `m${id}`): DmMessage => ({
  at: when,
  clientId: `c${id}`,
  from,
  id,
  text,
})

test('day label: today, yesterday, then the short date', () => {
  assert.equal(dayLabel(at(20, 9), now), 'Today')
  assert.equal(dayLabel(at(19, 23), now), 'Yesterday')
  assert.equal(dayLabel(at(12, 9), now), '12 Dec')
  assert.equal(dayLabel(new Date(2025, 0, 3, 12).toISOString(), now), '3 Jan 2025')
})

test('clock time is 12-hour with the minutes padded', () => {
  assert.equal(clockTime(at(20, 15, 4)), '3:04 PM')
  assert.equal(clockTime(at(20, 0, 30)), '12:30 AM')
  assert.equal(clockTime('garbage'), '')
})

test('rows come newest first; one sender within two minutes on one day is one group', () => {
  const rows = chatRows(
    [
      msg(4, 'me', at(20, 9, 10)), // a new group: more than 2 min after 3
      msg(3, 'me', at(20, 9, 3)),
      msg(2, 'me', at(20, 9, 2)),
      msg(1, 'peer', at(20, 9, 1)),
    ],
    [],
    'me',
    now,
  )
  assert.deepEqual(
    rows.map((r) => [r.id, r.mine, r.groupStart, r.groupEnd]),
    [
      [4, true, true, true],
      [3, true, false, true],
      [2, true, true, false],
      [1, false, true, true],
    ],
  )
})

test('a day label sits on the first message of each day, and a new day breaks a group', () => {
  const rows = chatRows([msg(1, 'peer', at(19, 23, 59)), msg(2, 'peer', at(20, 0, 0))], [], 'me', now).reverse()
  assert.deepEqual(
    rows.map((r) => [r.day, r.groupStart, r.groupEnd]),
    [
      ['Yesterday', true, true],
      ['Today', true, true],
    ],
  )
})

test('a message the cache holds after the send and a poll also brought shows once, as sent', () => {
  const peer = msg(1, 'peer', at(20, 9))
  const sent = { ...msg(2, 'me', at(20, 9, 1), 'gm'), clientId: 'k1' }
  const box = outbox([], { message: { after: 1, at: at(20, 9, 1), clientId: 'k1', text: 'gm' }, type: 'send' })
  // withSent put it at the front of page 1; then a refetch shifted the pages, so page 2 starts with it too.
  const cached = withSent({ pages: [{ messages: [peer] }] }, sent)!
  const polled = { pages: [cached.pages[0], { messages: [{ ...sent }, { ...peer }] }] }
  // The poll first, then the late confirm: withSent finds it and changes nothing.
  assert.equal(withSent(polled, sent), polled)
  const rows = chatRows(
    polled.pages.flatMap((p) => p.messages),
    box,
    'me',
    now,
  )
  assert.deepEqual(
    rows.map((r) => [r.key, r.status, r.id]),
    [
      ['me:k1', 'sent', 2],
      ['peer:c1', 'sent', 1],
    ],
  )
})

test('optimistic send: pending, confirmed by clientId, then a failure and a retry', () => {
  const sending = { after: 1, at: at(20, 9, 1), clientId: 'k1', text: 'gm' }
  let box = outbox([], { message: sending, type: 'send' })
  let rows = chatRows([msg(1, 'peer', at(20, 9))], box, 'me', now)
  assert.deepEqual(
    rows.map((r) => [r.key, r.status]),
    [
      ['me:k1', 'pending'],
      ['peer:c1', 'sent'],
    ],
  )

  // The server has it (a poll came first): the outgoing copy hides, and the cell keeps its key.
  const stored = { ...msg(2, 'me', at(20, 9, 1), 'gm'), clientId: 'k1' }
  rows = chatRows([stored, msg(1, 'peer', at(20, 9))], box, 'me', now)
  assert.deepEqual(
    rows.map((r) => [r.key, r.status, r.id]),
    [
      ['me:k1', 'sent', 2],
      ['peer:c1', 'sent', 1],
    ],
  )
  box = outbox(box, { clientId: 'k1', type: 'confirm' })
  assert.deepEqual(box, [])

  // A second one fails, stands alone with its retry line, then goes again with the same clientId.
  box = outbox(box, { message: { after: 2, at: at(20, 9, 2), clientId: 'k2', text: 'there?' }, type: 'send' })
  box = outbox(box, { clientId: 'k2', failure: 'retry', type: 'fail' })
  rows = chatRows([stored], box, 'me', now)
  assert.deepEqual(
    rows.map((r) => [r.key, r.status, r.groupStart, r.groupEnd]),
    [
      ['me:k2', 'failed', true, true],
      ['me:k1', 'sent', true, true],
    ],
  )
  box = outbox(box, { after: 2, clientId: 'k2', type: 'retry' })
  assert.deepEqual(box, [{ after: 2, at: at(20, 9, 2), clientId: 'k2', failure: null, text: 'there?' }])
  assert.equal(chatRows([stored], box, 'me', now)[0].status, 'pending')

  // A refused one can only be deleted; a delete or a prune empties the outbox, and a no-op keeps the same list.
  box = outbox(box, { clientId: 'k2', failure: 'final', type: 'fail' })
  assert.equal(chatRows([stored], box, 'me', now)[0].status, 'rejected')
  assert.deepEqual(outbox(box, { clientId: 'k2', type: 'dismiss' }), [])
  assert.deepEqual(outbox(box, { stored: new Set(['k2']), type: 'prune' }), [])
  assert.equal(outbox(box, { stored: new Set(['other']), type: 'prune' }), box)
})

test('a pending message stays above a reply that lands before its confirm, and keeps its place after', () => {
  const box = outbox([], { message: { after: 1, at: at(20, 9, 1), clientId: 'k1', text: 'gm' }, type: 'send' })
  const first = msg(1, 'peer', at(20, 9))
  const reply = msg(3, 'peer', at(20, 9, 2))
  const order = (rows: ReturnType<typeof chatRows>) => rows.map((r) => r.key).reverse()
  assert.deepEqual(order(chatRows([reply, first], box, 'me', now)), ['peer:c1', 'me:k1', 'peer:c3'])
  const confirmed = { ...msg(2, 'me', at(20, 9, 1), 'gm'), clientId: 'k1' }
  assert.deepEqual(order(chatRows([reply, confirmed, first], [], 'me', now)), ['peer:c1', 'me:k1', 'peer:c3'])
  assert.equal(newestId([reply, first]), 3)
  assert.equal(newestId([]), 0)
})

test('a failed send can be retried only when a later try can work', () => {
  for (const code of [undefined, 'network', 'rate_limited', 'internal', 'upstream_error', 'unauthorized'])
    assert.equal(sendFailure(code), 'retry', code)
  for (const code of ['bad_request', 'not_found', 'not_in_network', 'forbidden', 'payload_too_large'])
    assert.equal(sendFailure(code), 'final', code)
})

test('the thread polls while on top, and stops for good once the chat is closed', () => {
  assert.equal(threadPoll(true, undefined, 3000), 3000)
  assert.equal(threadPoll(true, 'network', 3000), 3000)
  assert.equal(threadPoll(false, undefined, 3000), false)
  assert.equal(threadPoll(true, 'not_found', 3000), false)
  assert.equal(threadPoll(true, 'not_in_network', 3000), false)
  assert.equal(isClosedCode('bad_request'), false)
})

test('the read mark only moves forward, and only while the thread is visible', () => {
  assert.equal(shouldMark(5, 0, true), true)
  assert.equal(shouldMark(5, 5, true), false)
  assert.equal(shouldMark(4, 5, true), false)
  assert.equal(shouldMark(6, 5, false), false)
  assert.equal(shouldMark(null, 0, true), false)
})

test('a confirmed message goes to the front of the first page, once', () => {
  const data = { pageParams: [null], pages: [{ messages: [msg(1, 'peer', at(20, 9))], nextBefore: null }] }
  const sent = msg(2, 'me', at(20, 9, 1))
  const next = withSent(data, sent)
  assert.deepEqual(
    next?.pages[0].messages.map((m) => m.id),
    [2, 1],
  )
  assert.equal(withSent(next, sent), next)
  assert.equal(withSent(undefined, sent), undefined)
})

test('a draft is trimmed and must be 1 to max characters, counted as code points', () => {
  assert.deepEqual(draftOf('  hi \n', 5), { length: 2, ok: true, text: 'hi' })
  assert.equal(draftOf('   ', 5).ok, false)
  assert.equal(draftOf('👋👋👋👋👋', 5).ok, true)
  assert.equal(draftOf('123456', 5).ok, false)
})

test('inbox preview: "You: " on yours, whitespace folded, long text cut with an ellipsis', () => {
  assert.equal(inboxPreview({ from: 'me', text: 'gm' }, 'me'), 'You: gm')
  assert.equal(inboxPreview({ from: 'peer', text: 'see you\n\nat  the door' }, 'me'), 'see you at the door')
  assert.equal(inboxPreview({ from: 'peer', text: 'abcdefghij' }, 'me', 6), 'abcde…')
  assert.equal(inboxPreview({ from: 'peer', text: 'abcd   efgh' }, 'me', 6), 'abcd…')
  assert.equal(inboxPreview({ from: 'peer', text: '👋👋👋' }, 'me', 3), '👋👋👋')
})

test('the read mark never goes down', () => {
  assert.equal(keepMark(0, [3]), 3)
  assert.equal(keepMark(5, [3, 4]), 5)
  assert.equal(keepMark(2, []), 2)
  assert.equal(keepMark(2, [3, 9, 4]), 9)
})

test('Seen goes under your newest message with an id up to the mark, once', () => {
  const list = [
    msg(5, 'peer', at(20, 11)),
    msg(4, 'me', at(20, 10)),
    msg(2, 'me', at(20, 9)),
    msg(1, 'peer', at(20, 8)),
  ]
  const seen = (mark: number) =>
    chatRows(list, [], 'me', now, mark)
      .filter((r) => r.seen)
      .map((r) => r.id)
  assert.deepEqual(seen(0), [])
  assert.deepEqual(seen(3), [2])
  assert.deepEqual(seen(4), [4])
  assert.deepEqual(seen(9), [4])
})
