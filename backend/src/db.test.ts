import { expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'

import { openDb } from './db'

test('openDb creates the 18 tables', () => {
  const names = openDb(':memory:').query("select name from sqlite_master where type='table'").all()
  expect(names.length).toBe(18)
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

test('openDb adds rooms.description, null on the rooms made before it', () => {
  const path = `${tmpdir()}/tailseek-${crypto.randomUUID()}.db`
  const old = openDb(path)
  old.run('alter table rooms drop column description')
  old.run(
    "insert into rooms (id, host_profile_id, name, radius_m, is_public, created_at, closes_at) values ('r', 'p', 'Old', 50, 1, 'now', 'later')",
  )
  old.close()
  const db = openDb(path)
  expect(db.query('select name, description from rooms').get()).toEqual({ name: 'Old', description: null })
  db.close()
  expect(openDb(path).query('select description from rooms').get()).toEqual({ description: null })
  rmSync(path, { force: true })
})

test('openDb adds the demo columns to a database made before them', () => {
  const path = `${tmpdir()}/tailseek-${crypto.randomUUID()}.db`
  const old = openDb(path)
  old.run("insert into profiles (id, address, created_at) values ('p', 'a', 'now')")
  old.run('alter table profiles drop column demo')
  old.run('alter table rooms drop column demo')
  old.close()
  const db = openDb(path)
  expect(db.query('select demo from profiles').get()).toEqual({ demo: 0 })
  expect(db.query("select name from pragma_table_info('rooms') where name = 'demo'").get()).toEqual({ name: 'demo' })
  db.close()
  rmSync(path, { force: true })
})
