import { address, createSolanaRpc } from '@solana/kit'
import { expect, test } from 'bun:test'

import { createChain } from './chain'

const rpc = createSolanaRpc('http://127.0.0.1:9')
const OWNER = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin'
const MINT = address('GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4')
const token = { mint: MINT, memberNumber: 7n, tokenAccount: MINT }

test('both reads succeed: the first Genesis Token and the name', async () => {
  const chain = createChain(rpc, {
    genesisTokens: async () => [token],
    primarySkrDomain: async () => 'fox.skr',
    skrDomains: async () => [],
  })
  expect(await chain.readIdentity(OWNER)).toEqual({ sgtMint: MINT, skrName: 'fox.skr' })
})

test('a wallet with no Genesis Token and no name reads as null, not as a failure', async () => {
  const chain = createChain(rpc, {
    genesisTokens: async () => [],
    primarySkrDomain: async () => null,
    skrDomains: async () => [],
  })
  expect(await chain.readIdentity(OWNER)).toEqual({ sgtMint: null, skrName: null })
})

test('a failed name read keeps the Genesis Token result', async () => {
  const chain = createChain(rpc, {
    genesisTokens: async () => [token],
    primarySkrDomain: async () => {
      throw new Error('NFT-wrapped .skr names are not supported')
    },
    skrDomains: async () => [],
  })
  expect(await chain.readIdentity(OWNER)).toEqual({ sgtMint: MINT, skrName: undefined })
})

test('a failed Genesis Token read keeps the name result', async () => {
  const chain = createChain(rpc, {
    genesisTokens: async () => {
      throw new Error('429')
    },
    primarySkrDomain: async () => 'fox.skr',
    skrDomains: async () => [],
  })
  expect(await chain.readIdentity(OWNER)).toEqual({ sgtMint: undefined, skrName: 'fox.skr' })
})

test('no primary name: the first .skr name the wallet owns', async () => {
  const chain = createChain(rpc, {
    genesisTokens: async () => [token],
    primarySkrDomain: async () => null,
    skrDomains: async () => ['drbuwono.skr', 'zed.skr'],
  })
  expect(await chain.readIdentity(OWNER)).toEqual({ sgtMint: MINT, skrName: 'drbuwono.skr' })
})
