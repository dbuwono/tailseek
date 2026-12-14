export type ClusterName = 'devnet' | 'mainnet'

/** Default to devnet so an unconfigured development build cannot spend real SOL. */
export function clusterName(value: string | undefined): ClusterName {
  if (!value || value === 'devnet') return 'devnet'
  if (value === 'mainnet') return 'mainnet'
  throw new Error('EXPO_PUBLIC_SOLANA_CLUSTER must be mainnet or devnet.')
}

/** The backend relays chain reads by default, so a keyed RPC URL never ships in the APK. */
export const clusterRpcUrl = (apiUrl: string, override: string | undefined) => override || `${apiUrl}/rpc`

/** Only the relay gets the session token, so a build with its own RPC never hands it to a third party. */
export const relayHeaders = (rpcUrl: string, apiUrl: string, token: string | null | undefined) =>
  token && rpcUrl === `${apiUrl}/rpc` ? { authorization: `Bearer ${token}` } : undefined

/** The Solana Explorer page of a transaction; mainnet is the Explorer's default cluster. */
export const explorerTxUrl = (name: ClusterName, signature: string) =>
  `https://explorer.solana.com/tx/${signature}${name === 'devnet' ? '?cluster=devnet' : ''}`
