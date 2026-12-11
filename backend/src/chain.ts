import { getPrimarySkrDomain, getSkrDomains } from '@solana-mobile/skr-domain'
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { address, createSolanaRpc } from '@solana/kit'

/** What the chain says about a wallet. `undefined` means the read failed, so the stored value stays. */
export type Identity = { sgtMint: string | null | undefined; skrName: string | null | undefined }
export type Chain = { readIdentity(owner: string): Promise<Identity> }

type Rpc = ReturnType<typeof createSolanaRpc>
type Reads = {
  genesisTokens: typeof getSeekerGenesisTokens
  primarySkrDomain: typeof getPrimarySkrDomain
  skrDomains: typeof getSkrDomains
}

const TIMEOUT_MS = 5_000

/**
 * A log line for a failed read: the error name and the Solana error code or HTTP status only. The message is not
 * logged, because an RPC error can hold the RPC URL and its key.
 */
export function describe(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown'
  const context = (error as { context?: { __code?: number; statusCode?: number } }).context
  return [error.name, context?.__code, context?.statusCode].filter((part) => part !== undefined).join(' ')
}

function settled<T>(result: PromiseSettledResult<T>, what: string): T | undefined {
  if (result.status === 'fulfilled') return result.value
  console.error(`${what} read failed: ${describe(result.reason)}`)
  return undefined
}

/**
 * Reads the Seeker Genesis Token and the primary .skr name of a wallet on mainnet. The two reads are independent: a
 * failed name read (for example an NFT-wrapped name, which the library does not support) keeps the Genesis Token
 * result. A wallet with no primary name set uses the first .skr name it owns (the Seeker wallet shows owned names
 * whether or not one is primary). A wallet with more than one Genesis Token uses the one with the lowest member number. Both reads stop after
 * 5 seconds, so a slow RPC cannot hold a sign-in open. `reads` exists for tests.
 */
export function createChain(
  rpc: Rpc,
  reads: Reads = {
    genesisTokens: getSeekerGenesisTokens,
    primarySkrDomain: getPrimarySkrDomain,
    skrDomains: getSkrDomains,
  },
): Chain {
  return {
    async readIdentity(owner) {
      const wallet = address(owner)
      const abortSignal = AbortSignal.timeout(TIMEOUT_MS)
      const [tokens, skrName] = await Promise.allSettled([
        reads.genesisTokens(rpc, wallet, { abortSignal }),
        (async () =>
          (await reads.primarySkrDomain(rpc, wallet, { abortSignal })) ??
          (await reads.skrDomains(rpc, wallet, { abortSignal }))[0] ??
          null)(),
      ])
      const sgt = settled(tokens, 'Genesis Token')
      return { sgtMint: sgt === undefined ? undefined : (sgt[0]?.mint ?? null), skrName: settled(skrName, '.skr name') }
    },
  }
}
