import type { QueryClient, QueryKey } from '@tanstack/react-query'

/**
 * Edits the cached list in place, or refetches it when there is nothing to edit yet or a fetch is running (its answer
 * would overwrite the edit).
 */
export function editOrInvalidate<T>(client: QueryClient, queryKey: QueryKey, change: (prev: T) => T) {
  const prev = client.getQueryData<T>(queryKey)
  if (prev !== undefined && client.isFetching({ queryKey }) === 0) client.setQueryData<T>(queryKey, change(prev))
  else void client.invalidateQueries({ queryKey })
}
