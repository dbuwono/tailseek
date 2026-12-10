import assert from 'node:assert/strict'
import test from 'node:test'

import { ApiError } from '../../auth/data-access/api-fetch.ts'
import { refreshToast } from './refresh-toast.ts'

test('a 429 says how long to wait, and any other failure says it failed', () => {
  assert.equal(refreshToast(new ApiError('rate_limited', 'x', 42)), 'Try again in 42 s')
  assert.equal(refreshToast(new ApiError('rate_limited', 'x')), 'Try again in a minute')
  assert.equal(refreshToast(new ApiError('network', 'x')), "Couldn't refresh.")
})
