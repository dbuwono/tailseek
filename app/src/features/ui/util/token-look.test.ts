import assert from 'node:assert/strict'
import { test } from 'node:test'

import { TOKEN_TINTS, tokenMonogram, tokenTint } from './token-look.ts'

test('a ticker always gets the same tint, whatever its case', () => {
  assert.equal(tokenTint('bonk'), tokenTint('BONK'))
  assert.ok((TOKEN_TINTS as readonly string[]).includes(tokenTint('JUP')))
})

test('the monogram is the first letter or digit of the ticker', () => {
  assert.equal(tokenMonogram('bonk'), 'B')
  assert.equal(tokenMonogram('$WIF'), 'W')
  assert.equal(tokenMonogram('1INCH'), '1')
  assert.equal(tokenMonogram(''), '?')
})
