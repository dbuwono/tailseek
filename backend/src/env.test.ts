import { expect, test } from 'bun:test'

import { loadEnv } from './env'

test('loadEnv names the missing key', () => {
  expect(() => loadEnv({})).toThrow('COINGECKO_API_KEY')
})

test('loadEnv fills the defaults for local development', () => {
  const env = loadEnv({ COINGECKO_API_KEY: 'test-key' })
  expect(env.port).toBe(8787)
  expect(env.publicBaseUrl).toBe('http://localhost:8787')
  expect(env.mainnetRpcUrl).toBe('https://api.mainnet-beta.solana.com')
  expect(env.devnetRpcUrl).toBe('https://api.devnet.solana.com')
  expect(env.dbPath).toBe('./data/tailseek.db')
})

test('an empty value counts as unset, so a copied .env.example keeps the defaults', () => {
  const env = loadEnv({ COINGECKO_API_KEY: 'test-key', PORT: '', PUBLIC_BASE_URL: '', DEVNET_TIP_MINT: '' })
  expect(env.port).toBe(8787)
  expect(env.publicBaseUrl).toBe('http://localhost:8787')
  expect(env.devnetTipMint).toBeNull()
})
