import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.EXPO_PUBLIC_CLUSTER ??= 'devnet';
const { resolveCluster } = await import('./cluster.ts');

test('a cluster name resolves to its chain id and public node', () => {
  assert.deepEqual(resolveCluster('devnet'), { id: 'solana:devnet', url: 'https://api.devnet.solana.com' });
  assert.equal(resolveCluster('mainnet').id, 'solana:mainnet');
});

test('an RPC override replaces the node and keeps the chain id; a blank one does not', () => {
  assert.deepEqual(resolveCluster('mainnet', ' https://rpc.example/x '), {
    id: 'solana:mainnet',
    url: 'https://rpc.example/x',
  });
  assert.equal(resolveCluster('devnet', '  ').url, 'https://api.devnet.solana.com');
});

test('a missing or unknown cluster is refused', () => {
  assert.throws(() => resolveCluster(undefined), /EXPO_PUBLIC_CLUSTER/);
  assert.throws(() => resolveCluster('testnet'), /EXPO_PUBLIC_CLUSTER/);
});
