import { expect, spyOn, test } from 'bun:test'

import { loadEnv } from './env'

const BASE = { COINGECKO_API_KEY: 'test-key', DATABASE_URL: 'postgres://localhost/tailseek' }

test('loadEnv names the missing key', () => {
  expect(() => loadEnv({})).toThrow('COINGECKO_API_KEY')
  expect(() => loadEnv({ COINGECKO_API_KEY: 'test-key' })).toThrow('DATABASE_URL')
})

test('loadEnv fills the defaults for local development', () => {
  const env = loadEnv(BASE)
  expect(env.port).toBe(8787)
  expect(env.publicBaseUrl).toBe('http://localhost:8787')
  expect(env.mainnetRpcUrl).toBe('https://api.mainnet-beta.solana.com')
  expect(env.devnetRpcUrl).toBe('https://api.devnet.solana.com')
  expect(env.databaseUrl).toBe('postgres://localhost/tailseek')
})

test('a PUBLIC_BASE_URL without http or https stops the server at startup', () => {
  for (const value of ['api.tailseek.xyz', 'ftp://api.tailseek.xyz'])
    expect(() => loadEnv({ ...BASE, PUBLIC_BASE_URL: value })).toThrow('PUBLIC_BASE_URL')
})

test('an empty value counts as unset, so a copied .env.example keeps the defaults', () => {
  const env = loadEnv({ ...BASE, PORT: '', PUBLIC_BASE_URL: '', DEVNET_TIP_MINT: '' })
  expect(env.port).toBe(8787)
  expect(env.publicBaseUrl).toBe('http://localhost:8787')
  expect(env.devnetTipMint).toBeNull()
})

test('DEMO_SEED counts only with DEMO_CREW=1, and a bad point or address only warns and turns the seed off', () => {
  const address = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
  const base = { ...BASE, DEMO_SEED: '-6.2, 106.8166', DEMO_SEED_FOR: address }
  expect(loadEnv(base)).toMatchObject({ demoCrew: false, demoSeed: null, demoSeedFor: address })
  expect(loadEnv({ ...base, DEMO_CREW: '1' }).demoSeed).toEqual({ lat: -6.2, lng: 106.8166 })
  const warn = spyOn(console, 'warn').mockImplementation(() => {})
  try {
    for (const DEMO_SEED of ['-6.2', '-6.2,', '91,0', '0,181', 'a,b', '1,2,3', '"-6.2,106.8"', '-6.2 106.8'])
      expect(loadEnv({ ...base, DEMO_CREW: '1', DEMO_SEED }).demoSeed).toBeNull()
    expect(loadEnv({ ...base, DEMO_CREW: '1', DEMO_SEED_FOR: 'not-an-address' }).demoSeed).toBeNull()
    expect(warn).toHaveBeenCalledTimes(9)
  } finally {
    warn.mockRestore()
  }
})
