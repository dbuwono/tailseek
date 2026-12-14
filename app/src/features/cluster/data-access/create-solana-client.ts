import { createClient } from '@solana/kit'
import { solanaRpcConnection } from '@solana/kit-plugin-rpc'
import type { SolanaCluster } from '@wallet-ui/react-native-kit'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { relayHeaders } from '@/features/cluster/util/app-cluster'

/** Pass the session token so the relay limits each person, not everyone on one venue Wi-Fi. */
export function createSolanaClient(cluster: SolanaCluster, token?: string | null) {
  const headers = relayHeaders(cluster.url, API_URL, token)
  return createClient().use(
    solanaRpcConnection({
      rpcConfig: headers ? { headers } : undefined,
      rpcSubscriptionsUrl: cluster.urlWs,
      rpcUrl: cluster.url,
    }),
  )
}

export type SolanaClient = ReturnType<typeof createSolanaClient>
