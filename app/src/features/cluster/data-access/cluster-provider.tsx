import type { SolanaCluster } from '@wallet-ui/react-native-kit'
import type { PropsWithChildren } from 'react'
import { createContext, useContext } from 'react'

import { APP_CLUSTER } from '@/features/cluster/data-access/cluster-store'
import { createSolanaClient, type SolanaClient } from '@/features/cluster/data-access/create-solana-client'

export interface ClusterContextValue {
  client: SolanaClient
  cluster: SolanaCluster
}

const VALUE: ClusterContextValue = { client: createSolanaClient(APP_CLUSTER), cluster: APP_CLUSTER }

const ClusterContext = createContext<ClusterContextValue | undefined>(undefined)

export function ClusterProvider({ children }: PropsWithChildren) {
  return <ClusterContext.Provider value={VALUE}>{children}</ClusterContext.Provider>
}

export function useAppCluster() {
  const context = useContext(ClusterContext)
  if (!context) {
    throw new Error('useAppCluster must be used within ClusterProvider')
  }
  return context
}
