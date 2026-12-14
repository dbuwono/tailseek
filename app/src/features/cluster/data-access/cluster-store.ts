import { createSolanaDevnet, createSolanaMainnet } from '@wallet-ui/react-native-kit'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { clusterName, clusterRpcUrl, explorerTxUrl } from '@/features/cluster/util/app-cluster'

const name = clusterName(process.env.EXPO_PUBLIC_SOLANA_CLUSTER)
const url = clusterRpcUrl(API_URL, process.env.EXPO_PUBLIC_SOLANA_RPC_URL)

export const APP_CLUSTER = name === 'mainnet' ? createSolanaMainnet(url) : createSolanaDevnet(url)

/** Keep trades on mainnet because a devnet wallet session cannot send them. */
export const APP_IS_MAINNET = name === 'mainnet'

export const explorerUrl = (signature: string) => explorerTxUrl(name, signature)
