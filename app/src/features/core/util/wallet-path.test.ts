import assert from 'node:assert/strict'
import test from 'node:test'

import { probeOr, walletPath } from './wallet-path.ts'

test('only the certified Seeker wallet takes the Seeker Connect path', () => {
  assert.equal(walletPath('certified'), 'seeker')
  for (const availability of ['other', 'none', undefined]) assert.equal(walletPath(availability), 'mwa')
})

test('a probe that fails or never settles falls back to MWA', async () => {
  assert.equal(await probeOr(new Promise<string>(() => {}), 'mwa', 10), 'mwa')
  assert.equal(await probeOr(Promise.reject(new Error('not-configured')), 'mwa', 10), 'mwa')
  assert.equal(await probeOr(Promise.resolve('seeker'), 'mwa', 10), 'seeker')
})
