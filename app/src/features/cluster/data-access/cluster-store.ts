import { createSolanaDevnet, createSolanaMainnet } from '@wallet-ui/react-native-kit'

import { clusterName, clusterRpcUrl, explorerTxUrl } from '@/features/cluster/util/app-cluster'

const name = clusterName(process.env.EXPO_PUBLIC_SOLANA_CLUSTER)
const url = clusterRpcUrl(name, process.env.EXPO_PUBLIC_SOLANA_RPC_URL)

/** The one cluster the app signs and reads handshakes on, fixed per build by `EXPO_PUBLIC_SOLANA_CLUSTER`. */
export const APP_CLUSTER = name === 'mainnet' ? createSolanaMainnet(url) : createSolanaDevnet(url)

/** Trades are mainnet-only: a devnet build's wallet session cannot send them. */
export const APP_IS_MAINNET = name === 'mainnet'

export const explorerUrl = (signature: string) => explorerTxUrl(name, signature)
