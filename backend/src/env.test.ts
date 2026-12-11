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
  expect(env.solanaCluster).toBe('devnet')
  expect(env.memoRpcUrl).toBe('https://api.devnet.solana.com')
  expect(env.databaseUrl).toBe('postgres://localhost/tailseek')
})

test('a PUBLIC_BASE_URL without http or https stops the server at startup', () => {
  for (const value of ['api.tailseek.xyz', 'ftp://api.tailseek.xyz'])
    expect(() => loadEnv({ ...BASE, PUBLIC_BASE_URL: value })).toThrow('PUBLIC_BASE_URL')
})

test('an empty value counts as unset, so a copied .env.example keeps the defaults', () => {
  const env = loadEnv({ ...BASE, PORT: '', PUBLIC_BASE_URL: '', SOLANA_CLUSTER: '', SOLANA_MEMO_RPC_URL: '' })
  expect(env.port).toBe(8787)
  expect(env.publicBaseUrl).toBe('http://localhost:8787')
  expect(env.solanaCluster).toBe('devnet')
  expect(env.memoRpcUrl).toBe('https://api.devnet.solana.com')
})

test('the memo check reads the RPC of SOLANA_CLUSTER: its own URL, else the URL of that cluster, else the public one', () => {
  const mainnet = { ...BASE, SOLANA_CLUSTER: 'mainnet' }
  const keyed = { SOLANA_MAINNET_RPC_URL: 'https://main.example', SOLANA_DEVNET_RPC_URL: 'https://dev.example' }
  expect(loadEnv(mainnet).memoRpcUrl).toBe('https://api.mainnet-beta.solana.com')
  expect(loadEnv({ ...mainnet, ...keyed }).memoRpcUrl).toBe('https://main.example')
  expect(loadEnv({ ...mainnet, ...keyed, SOLANA_MEMO_RPC_URL: 'https://memo.example' }).memoRpcUrl).toBe(
    'https://memo.example',
  )
  expect(loadEnv({ ...BASE, ...keyed }).memoRpcUrl).toBe('https://dev.example')
  expect(loadEnv({ ...BASE, ...keyed, SOLANA_CLUSTER: 'devnet' }).memoRpcUrl).toBe('https://dev.example')
  expect(() => loadEnv({ ...BASE, SOLANA_CLUSTER: 'mainnet-beta' })).toThrow('SOLANA_CLUSTER')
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

test('FCM_SERVICE_ACCOUNT is the base64 of a key file; a bad one only warns, without the value, and turns push off', () => {
  const key = {
    type: 'service_account',
    project_id: 'tailseek-test',
    client_email: 'push@tailseek-test.iam.gserviceaccount.com',
    private_key: '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n',
  }
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64')
  expect(loadEnv(BASE).fcm).toBeNull()
  expect(loadEnv({ ...BASE, FCM_SERVICE_ACCOUNT: encode(key) }).fcm).toEqual({
    projectId: 'tailseek-test',
    clientEmail: 'push@tailseek-test.iam.gserviceaccount.com',
    privateKey: key.private_key,
  })
  const warn = spyOn(console, 'warn').mockImplementation(() => {})
  try {
    for (const value of [
      'not base64 json',
      encode({ ...key, project_id: '../evil' }),
      encode({ ...key, private_key: 'secret-but-not-a-key' }),
      encode({ ...key, client_email: undefined }),
      encode([key]),
    ])
      expect(loadEnv({ ...BASE, FCM_SERVICE_ACCOUNT: value }).fcm).toBeNull()
    expect(warn).toHaveBeenCalledTimes(5)
    expect(warn.mock.calls.flat().join(' ')).not.toContain('secret-but-not-a-key')
  } finally {
    warn.mockRestore()
  }
})
