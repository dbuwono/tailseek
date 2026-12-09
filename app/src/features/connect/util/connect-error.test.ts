import assert from 'node:assert/strict'
import test from 'node:test'

import { describeConnectError } from './connect-error.ts'

test('a closed wallet reads as cancelled', () => {
  for (const error of [new Error('CancellationException'), { code: 'ERROR_ASSOCIATION_CANCELLED' }]) {
    assert.deepEqual(describeConnectError(error), { text: 'Connect cancelled.', title: 'WALLET', tone: 'info' })
  }
})

test('anything else is one fixed line, never the wallet text', () => {
  for (const error of [new Error('java.net.SocketTimeoutException: secret'), 'x', null]) {
    const { text, tone } = describeConnectError(error)
    assert.equal(text, "Wallet didn't answer. Try again.")
    assert.equal(tone, 'danger')
  }
})
