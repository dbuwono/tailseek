import assert from 'node:assert/strict'
import test from 'node:test'

import { clusterName, clusterRpcUrl, explorerTxUrl } from './app-cluster.ts'

test('the build picks its cluster; unset is devnet and a typo stops the app', () => {
  assert.equal(clusterName(undefined), 'devnet')
  assert.equal(clusterName(''), 'devnet')
  assert.equal(clusterName('devnet'), 'devnet')
  assert.equal(clusterName('mainnet'), 'mainnet')
  assert.throws(() => clusterName('mainnet-beta'), /EXPO_PUBLIC_SOLANA_CLUSTER/)
})

test('the RPC is the public one of the cluster unless the build sets its own', () => {
  assert.equal(clusterRpcUrl('mainnet', undefined), 'https://api.mainnet-beta.solana.com')
  assert.equal(clusterRpcUrl('mainnet', ''), 'https://api.mainnet-beta.solana.com')
  assert.equal(clusterRpcUrl('devnet', undefined), 'https://api.devnet.solana.com')
  assert.equal(clusterRpcUrl('mainnet', 'https://rpc.example.com'), 'https://rpc.example.com')
})

test('an explorer link names devnet only on devnet', () => {
  assert.equal(explorerTxUrl('devnet', 'sig'), 'https://explorer.solana.com/tx/sig?cluster=devnet')
  assert.equal(explorerTxUrl('mainnet', 'sig'), 'https://explorer.solana.com/tx/sig')
})
