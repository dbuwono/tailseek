import assert from 'node:assert/strict'
import test from 'node:test'

import { describeConnectError } from './connect-error.ts'

test('a closed wallet reads as cancelled', () => {
  for (const error of [
    new Error('CancellationException'),
    { code: 'ERROR_ASSOCIATION_CANCELLED' },
    { code: 'authorization-declined' },
    { code: 'request-declined' },
    { code: 'cancelled' },
  ]) {
    assert.deepEqual(describeConnectError(error), { text: 'Connect cancelled.', title: 'WALLET', tone: 'info' })
  }
})

test('no wallet on either path says so', () => {
  for (const code of ['no-wallet-found', 'ERROR_WALLET_NOT_FOUND']) {
    assert.deepEqual(describeConnectError({ code }), {
      text: 'Install a Solana wallet first.',
      title: 'NO WALLET',
      tone: 'danger',
    })
  }
})

test('anything else is one fixed line, never the wallet text', () => {
  for (const error of [
    new Error('java.net.SocketTimeoutException: secret'),
    { code: 'association-failed' },
    { code: 'wallet-error' },
    'x',
    null,
  ]) {
    const { text, tone } = describeConnectError(error)
    assert.equal(text, "Wallet didn't answer. Try again.")
    assert.equal(tone, 'danger')
  }
})
