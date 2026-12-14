import assert from 'node:assert/strict'
import test from 'node:test'

import { clusterName, clusterRpcUrl, explorerTxUrl, relayHeaders } from './app-cluster.ts'

test('the build picks its cluster; unset is devnet and a typo stops the app', () => {
  assert.equal(clusterName(undefined), 'devnet')
  assert.equal(clusterName(''), 'devnet')
  assert.equal(clusterName('devnet'), 'devnet')
  assert.equal(clusterName('mainnet'), 'mainnet')
  assert.throws(() => clusterName('mainnet-beta'), /EXPO_PUBLIC_SOLANA_CLUSTER/)
})

test('the RPC is the backend relay unless the build sets its own', () => {
  assert.equal(clusterRpcUrl('https://api.test', undefined), 'https://api.test/rpc')
  assert.equal(clusterRpcUrl('https://api.test', ''), 'https://api.test/rpc')
  assert.equal(clusterRpcUrl('https://api.test', 'https://rpc.example.com'), 'https://rpc.example.com')
})

test('the session token goes to the relay only', () => {
  assert.deepEqual(relayHeaders('https://api.test/rpc', 'https://api.test', 'tok'), { authorization: 'Bearer tok' })
  assert.equal(relayHeaders('https://api.test/rpc', 'https://api.test', null), undefined)
  assert.equal(relayHeaders('https://rpc.example.com', 'https://api.test', 'tok'), undefined)
})

test('an explorer link names devnet only on devnet', () => {
  assert.equal(explorerTxUrl('devnet', 'sig'), 'https://explorer.solana.com/tx/sig?cluster=devnet')
  assert.equal(explorerTxUrl('mainnet', 'sig'), 'https://explorer.solana.com/tx/sig')
})
