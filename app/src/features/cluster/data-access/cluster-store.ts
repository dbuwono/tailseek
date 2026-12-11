import { createSolanaDevnet, createSolanaMainnet } from '@wallet-ui/react-native-kit'

import { clusterName, clusterRpcUrl, explorerTxUrl } from '@/features/cluster/util/app-cluster'

const name = clusterName(process.env.EXPO_PUBLIC_SOLANA_CLUSTER)
const url = clusterRpcUrl(name, process.env.EXPO_PUBLIC_SOLANA_RPC_URL)

export const APP_CLUSTER = name === 'mainnet' ? createSolanaMainnet(url) : createSolanaDevnet(url)

/** Keep trades on mainnet because a devnet wallet session cannot send them. */
export const APP_IS_MAINNET = name === 'mainnet'

export const explorerUrl = (signature: string) => explorerTxUrl(name, signature)
