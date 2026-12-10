import { expect, spyOn, test } from 'bun:test'

import { createTasks } from './tasks'
import { testDb } from './test-db'

test('a failed task logs its SQLSTATE and never its message, and the next task still runs', async () => {
  const tasks = createTasks()
  const errors = spyOn(console, 'error').mockImplementation(() => {})
  try {
    tasks.run('probe', () => testDb.db`select 1 / 0`)
    tasks.run('plain', async () => {
      throw new Error('secret value')
    })
    let ran = false
    tasks.run('after', async () => {
      ran = true
    })
    await tasks.settle()
    expect(errors.mock.calls.map((call) => String(call[0])).toSorted()).toEqual([
      'plain failed: Error',
      'probe failed: PostgresError 22012',
    ])
    expect(ran).toBe(true)
  } finally {
    errors.mockRestore()
  }
})
