import assert from 'node:assert/strict'
import test from 'node:test'

import { QueryClient } from '@tanstack/react-query'

import { editOrInvalidate } from './edit-or-invalidate.ts'

const KEY = ['waves', 'r']
const add = (prev: string[]) => [...prev, 'new']

/** A client whose query at KEY answers `answer` and counts its fetches. */
function setup(answer: string[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let fetches = 0
  client.setQueryDefaults(KEY, {
    queryFn: async () => {
      fetches++
      return answer
    },
  })
  return { client, fetches: () => fetches }
}

test('an idle cached list is edited in place, with no fetch', () => {
  const { client, fetches } = setup(['server'])
  client.setQueryData(KEY, ['old'])
  editOrInvalidate(client, KEY, add)
  assert.deepEqual(client.getQueryData(KEY), ['old', 'new'])
  assert.equal(fetches(), 0)
  client.clear()
})

test('nothing cached yet: no edit, the query is marked for a refetch', () => {
  const { client } = setup(['server'])
  client.getQueryCache().build(client, { queryKey: KEY })
  let changed = false
  editOrInvalidate<string[]>(client, KEY, (prev) => {
    changed = true
    return prev
  })
  assert.equal(changed, false)
  assert.equal(client.getQueryData(KEY), undefined)
  assert.equal(client.getQueryState(KEY)?.isInvalidated, true)
  client.clear()
})

test('a fetch running: no edit, the list is refetched so the answer is not stale', async () => {
  const { client } = setup(['server'])
  client.setQueryData(KEY, ['old'])
  const running = client.fetchQuery({ queryKey: KEY, staleTime: 0 })
  assert.equal(client.isFetching({ queryKey: KEY }), 1)
  editOrInvalidate(client, KEY, add)
  assert.deepEqual(client.getQueryData(KEY), ['old'])
  assert.equal(client.getQueryState(KEY)?.isInvalidated, true)
  await running
  client.clear()
})
