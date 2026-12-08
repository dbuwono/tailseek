import assert from 'node:assert/strict'
import test from 'node:test'

import { findMemoSignature } from './find-memo-signature.ts'

const MEMO = 'lt1:abc123'

test('matches a memo behind the length prefix', () => {
  assert.equal(findMemoSignature([{ memo: `[${MEMO.length}] ${MEMO}`, signature: 's1' }], MEMO), 's1')
})

test('no match gives null', () => {
  assert.equal(findMemoSignature([], MEMO), null)
  assert.equal(findMemoSignature([{ memo: '[5] hello', signature: 's1' }], MEMO), null)
})

test('a null memo is skipped', () => {
  assert.equal(
    findMemoSignature(
      [
        { memo: null, signature: 's1' },
        { memo: `[${MEMO.length}] ${MEMO}`, signature: 's2' },
      ],
      MEMO,
    ),
    's2',
  )
})

test('a different lt1 memo does not match', () => {
  assert.equal(findMemoSignature([{ memo: '[10] lt1:other1', signature: 's1' }], MEMO), null)
})

test('the first match wins', () => {
  const memo = `[${MEMO.length}] ${MEMO}`
  assert.equal(
    findMemoSignature(
      [
        { memo, signature: 's1' },
        { memo, signature: 's2' },
      ],
      MEMO,
    ),
    's1',
  )
})

test('one memo among several in a transaction matches', () => {
  assert.equal(findMemoSignature([{ memo: `[5] hello; [${MEMO.length}] ${MEMO}`, signature: 's1' }], MEMO), 's1')
})

test('a failed transaction is skipped', () => {
  const memo = `[${MEMO.length}] ${MEMO}`
  assert.equal(
    findMemoSignature(
      [
        { err: { InstructionError: [0, 'Custom'] }, memo, signature: 's1' },
        { err: null, memo, signature: 's2' },
      ],
      MEMO,
    ),
    's2',
  )
})
