import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'

import { createMemoCheck, handshakeMemo, MEMO_PROGRAM } from './memo'

const SIGNER = 'Hf5UkVVekG1oeiDyW4nT5Qjj3i6o8NSBKsnqLQVGrdz3'
const OTHER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const MEMO = handshakeMemo('r1', SIGNER, OTHER, 'salt')

/** A `getTransaction` result in the jsonParsed shape that devnet returned on 2026-12-09. */
function transaction({
  memo = MEMO,
  programId = MEMO_PROGRAM,
  signer = SIGNER,
  signed = true,
  err = null as unknown,
} = {}) {
  return {
    blockTime: 1796754363,
    meta: { err },
    slot: 1,
    transaction: {
      message: {
        accountKeys: [
          { pubkey: signer, signer: signed, source: 'transaction', writable: true },
          { pubkey: MEMO_PROGRAM, signer: false, source: 'transaction', writable: false },
        ],
        instructions: [{ parsed: memo, program: 'spl-memo', programId, stackHeight: 1 }],
      },
    },
    version: 'legacy',
  }
}

/** A memo check whose RPC answers `reply` and records each request body. */
function checker(reply: unknown | (() => Response | Promise<Response>)) {
  const bodies: unknown[] = []
  const check = createMemoCheck({
    rpcUrl: 'https://api.devnet.solana.com',
    fetch: async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body)))
      return typeof reply === 'function' ? (reply as () => Response)() : Response.json(reply)
    },
  })
  return { check, bodies }
}

test('the memo does not depend on the order of the two keys', () => {
  const memo = handshakeMemo('r1', 'B', 'A', 's')
  expect(memo).toBe(handshakeMemo('r1', 'A', 'B', 's'))
  expect(memo).toMatch(/^lt1:[0-9a-f]{64}$/)
  expect(memo).toBe(`lt1:${createHash('sha256').update('r1|A|B|s').digest('hex')}`)
})

test('a confirmed transaction with the memo, signed by the signer, is ok', async () => {
  const { check, bodies } = checker({ jsonrpc: '2.0', id: 1, result: transaction() })
  expect(await check('sig', MEMO, SIGNER)).toBe('ok')
  expect(bodies).toEqual([
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'getTransaction',
      params: ['sig', { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }],
    },
  ])
})

test('each other transaction gets its own reason', async () => {
  const result = (tx: unknown) => checker({ jsonrpc: '2.0', id: 1, result: tx }).check('sig', MEMO, SIGNER)
  expect(await result(null)).toBe('not_found')
  expect(await result(transaction({ err: { InstructionError: [0, 'Custom'] } }))).toBe('failed')
  expect(await result(transaction({ memo: 'lt1:other' }))).toBe('wrong_memo')
  expect(await result(transaction({ programId: 'Fake1111111111111111111111111111111111111111' }))).toBe('wrong_memo')
  expect(await result(transaction({ signer: OTHER }))).toBe('wrong_signer')
  expect(await result(transaction({ signed: false }))).toBe('wrong_signer')
})

test('an answer with no status or a strange shape is rpc_error, never ok and never a throw', async () => {
  const result = (tx: unknown) => checker({ jsonrpc: '2.0', id: 1, result: tx }).check('sig', MEMO, SIGNER)
  expect(await result({ ...transaction(), meta: null })).toBe('rpc_error')
  expect(await result({ ...transaction(), meta: {} })).toBe('rpc_error')
  const message = transaction().transaction.message
  const withMessage = (next: unknown) => ({ ...transaction(), transaction: { message: next } })
  expect(await result(withMessage({ ...message, instructions: 'memo' }))).toBe('rpc_error')
  expect(await result(withMessage({ ...message, instructions: [null] }))).toBe('rpc_error')
  expect(await result(withMessage({ ...message, accountKeys: [null] }))).toBe('rpc_error')
  expect(await result({ meta: { err: null } })).toBe('rpc_error')
})

test('an RPC that fails, times out or answers an error is rpc_error, and nothing throws', async () => {
  expect(await checker(() => new Response('busy', { status: 503 })).check('sig', MEMO, SIGNER)).toBe('rpc_error')
  expect(await checker({ jsonrpc: '2.0', id: 1, error: { code: -32602 } }).check('sig', MEMO, SIGNER)).toBe('rpc_error')
  expect(
    await checker(() => Promise.reject(new DOMException('timed out', 'TimeoutError'))).check('sig', MEMO, SIGNER),
  ).toBe('rpc_error')
  expect(await checker(() => new Response('not json')).check('sig', MEMO, SIGNER)).toBe('rpc_error')
  const failedWithBody = () => Response.json({ jsonrpc: '2.0', id: 1, result: null }, { status: 500 })
  expect(await checker(failedWithBody).check('sig', MEMO, SIGNER)).toBe('rpc_error')
})
