import { createMMKV } from 'react-native-mmkv'

import type { SyncCache } from '@/features/cluster/data-access/sync-cache'

const storage = createMMKV({ id: 'tailseek' })

/** One JSON value under `storageKey` in the app's storage. Unreadable JSON counts as nothing. */
export function createJsonCache<T>(storageKey: string): SyncCache<T> {
  return {
    clear: () => storage.remove(storageKey),
    get: () => {
      const raw = storage.getString(storageKey)
      if (!raw) return undefined
      try {
        return JSON.parse(raw) as T
      } catch {
        return undefined
      }
    },
    set: (value) => storage.set(storageKey, JSON.stringify(value)),
  }
}
