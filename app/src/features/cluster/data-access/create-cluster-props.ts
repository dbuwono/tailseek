import { createJsonCache } from '@/features/core/data-access/storage'
import { createClusterStore, type ClusterStore } from '@/features/cluster/data-access/cluster-store'

export const APP_CLUSTER_STORAGE_KEY = 'wallet-ui:cluster'

export interface ClusterProviderConfig {
  store: ClusterStore
}

export function createClusterProps(): ClusterProviderConfig {
  const store = createClusterStore({ cache: createJsonCache(APP_CLUSTER_STORAGE_KEY) })
  return { store }
}
