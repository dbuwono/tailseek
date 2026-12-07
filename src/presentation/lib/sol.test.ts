import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatSol, shortAddress } from './sol.ts';

test('lamports are shown as SOL, truncated to four decimals, never rounded up', () => {
  assert.equal(formatSol(0n), '0 SOL');
  assert.equal(formatSol(1_000_000_000n), '1 SOL');
  assert.equal(formatSol(1_500_000_000n), '1.5 SOL');
  assert.equal(formatSol(1_999_999_999n), '1.9999 SOL');
  assert.equal(formatSol(5_000n), '0 SOL');
  assert.equal(formatSol(12_345_678_900_000_000_000n), '12345678900 SOL');
});

test('a long address keeps its ends', () => {
  assert.equal(shortAddress('So11111111111111111111111111111111111111112'), 'So11…1112');
  assert.equal(shortAddress('short'), 'short');
});
