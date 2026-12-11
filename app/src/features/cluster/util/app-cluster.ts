export type ClusterName = 'devnet' | 'mainnet'

const PUBLIC_RPC: Record<ClusterName, string> = {
  devnet: 'https://api.devnet.solana.com',
  mainnet: 'https://api.mainnet-beta.solana.com',
}

/** Default to devnet so an unconfigured development build cannot spend real SOL. */
export function clusterName(value: string | undefined): ClusterName {
  if (!value || value === 'devnet') return 'devnet'
  if (value === 'mainnet') return 'mainnet'
  throw new Error('EXPO_PUBLIC_SOLANA_CLUSTER must be mainnet or devnet.')
}

export const clusterRpcUrl = (name: ClusterName, override: string | undefined) => override || PUBLIC_RPC[name]

/** The Solana Explorer page of a transaction; mainnet is the Explorer's default cluster. */
export const explorerTxUrl = (name: ClusterName, signature: string) =>
  `https://explorer.solana.com/tx/${signature}${name === 'devnet' ? '?cluster=devnet' : ''}`
