export type ClusterName = 'devnet' | 'mainnet'

const PUBLIC_RPC: Record<ClusterName, string> = {
  devnet: 'https://api.devnet.solana.com',
  mainnet: 'https://api.mainnet-beta.solana.com',
}

/** The cluster of this build from `EXPO_PUBLIC_SOLANA_CLUSTER`; unset is devnet, so a dev build never spends real SOL. */
export function clusterName(value: string | undefined): ClusterName {
  if (!value || value === 'devnet') return 'devnet'
  if (value === 'mainnet') return 'mainnet'
  throw new Error('EXPO_PUBLIC_SOLANA_CLUSTER must be mainnet or devnet.')
}

/** `EXPO_PUBLIC_SOLANA_RPC_URL` when set, else the public RPC of the cluster. */
export const clusterRpcUrl = (name: ClusterName, override: string | undefined) => override || PUBLIC_RPC[name]

/** The Solana Explorer page of a transaction; mainnet is the Explorer's default cluster. */
export const explorerTxUrl = (name: ClusterName, signature: string) =>
  `https://explorer.solana.com/tx/${signature}${name === 'devnet' ? '?cluster=devnet' : ''}`
