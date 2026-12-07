import assert from 'node:assert/strict';
import { test } from 'node:test';

import { gate } from './scripts/audit-gate.mjs';

const advisory = (id, severity, name = 'pkg') => ({
  source: 1,
  name,
  title: `${name} advisory`,
  severity,
  url: `https://github.com/advisories/${id}`,
});

const report = (...advisories) => ({
  vulnerabilities: {
    pkg: { via: advisories },
    parent: { via: ['pkg'] },
  },
});

test('an allowlisted high advisory passes', () => {
  assert.deepEqual(gate(report(advisory('GHSA-aaaa', 'high')), [{ id: 'GHSA-aaaa' }]), {
    blocked: [],
    stale: [],
  });
});

test('a high or critical advisory outside the allowlist is blocked', () => {
  const { blocked } = gate(report(advisory('GHSA-aaaa', 'high'), advisory('GHSA-bbbb', 'critical')), [
    { id: 'GHSA-aaaa' },
  ]);
  assert.deepEqual(blocked, ['GHSA-bbbb critical pkg: pkg advisory']);
});

test('moderate and low advisories never block', () => {
  const { blocked } = gate(report(advisory('GHSA-cccc', 'moderate'), advisory('GHSA-dddd', 'low')), []);
  assert.deepEqual(blocked, []);
});

test('an allowlisted advisory that no longer appears is reported as stale', () => {
  assert.deepEqual(gate(report(), [{ id: 'GHSA-aaaa' }]).stale, ['GHSA-aaaa']);
});
