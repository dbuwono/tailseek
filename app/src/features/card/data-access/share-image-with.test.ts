import assert from 'node:assert/strict'
import test from 'node:test'

import { shareImageWith, type ShareImageDeps } from './share-image-with.ts'

function deps(over: Partial<ShareImageDeps<string>> = {}) {
  const calls: string[] = []
  const d: ShareImageDeps<string> = {
    capture: async (ref) => (calls.push(`capture:${ref}`), 'file:///tmp/card.png'),
    isAvailable: async () => true,
    shareFile: async (uri) => void calls.push(`file:${uri}`),
    shareText: async (text) => void calls.push(`text:${text}`),
    ...over,
  }
  return { calls, d }
}

test('shares the captured image', async () => {
  const { calls, d } = deps()
  assert.equal(await shareImageWith(d, 'view', 'hello'), 'image')
  assert.deepEqual(calls, ['capture:view', 'file:file:///tmp/card.png'])
})

test('falls back to the text when sharing a file is not available', async () => {
  const { calls, d } = deps({ isAvailable: async () => false })
  assert.equal(await shareImageWith(d, 'view', 'hello'), 'text')
  assert.deepEqual(calls, ['text:hello'])
})

test('falls back to the text when the capture throws', async () => {
  const { calls, d } = deps({
    capture: async () => {
      throw new Error('no view')
    },
  })
  assert.equal(await shareImageWith(d, 'view', 'hello'), 'text')
  assert.deepEqual(calls, ['text:hello'])
})

test('falls back to the text when the file share throws', async () => {
  const { calls, d } = deps({
    shareFile: async () => {
      throw new Error('no activity')
    },
  })
  assert.equal(await shareImageWith(d, 'view', 'hello'), 'text')
  assert.deepEqual(calls, ['capture:view', 'text:hello'])
})
