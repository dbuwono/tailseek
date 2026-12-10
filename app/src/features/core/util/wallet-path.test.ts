import assert from 'node:assert/strict'
import test from 'node:test'

import { walletPath } from './wallet-path.ts'

test('only the certified Seeker wallet takes the Seeker Connect path', () => {
  assert.equal(walletPath('certified'), 'seeker')
  for (const availability of ['other', 'none', undefined]) assert.equal(walletPath(availability), 'mwa')
})
