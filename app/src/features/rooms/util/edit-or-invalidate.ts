import type { QueryClient, QueryKey } from '@tanstack/react-query'

/** Refetch while a read is in flight because its response could overwrite a local edit. */
export function editOrInvalidate<T>(client: QueryClient, queryKey: QueryKey, change: (prev: T) => T) {
  const prev = client.getQueryData<T>(queryKey)
  if (prev !== undefined && client.isFetching({ queryKey }) === 0) client.setQueryData<T>(queryKey, change(prev))
  else void client.invalidateQueries({ queryKey })
}
