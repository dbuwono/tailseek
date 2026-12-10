import { expect, test } from 'bun:test'

import { openDb } from './db'

test('openDb creates the 14 tables', () => {
  const names = openDb(':memory:').query("select name from sqlite_master where type='table'").all()
  expect(names.length).toBe(14)
})

test('a room radius outside 50 to 500 m is refused by the database', () => {
  const db = openDb(':memory:')
  const insert = (radius: number) =>
    db.run(
      "insert into rooms (id, host_profile_id, name, lat, lng, radius_m, is_public, created_at, closes_at) values (?, 'p', 'r', 0, 0, ?, 1, 'now', 'later')",
      [`room-${radius}`, radius],
    )
  expect(() => insert(49)).toThrow()
  expect(() => insert(501)).toThrow()
  expect(() => insert(50)).not.toThrow()
})
