import assert from 'node:assert/strict'
import { test } from 'node:test'

import { invalidSubjects } from './scripts/commit-lint.mjs'

test('conventional subjects pass, with or without a scope or a breaking mark', () => {
  assert.deepEqual(
    invalidSubjects([
      'feat(rooms): add the join check',
      'fix: handle a closed room',
      'feat(api)!: rename the wave route',
    ]),
    [],
  )
})

test('free-form subjects, unknown types and a missing space fail', () => {
  const subjects = [
    'Make it Tailseek: Android only, package id, unit tests',
    'feature(rooms): add the join check',
    'feat(rooms):add the join check',
    'feat(Rooms): add the join check',
  ]
  assert.deepEqual(invalidSubjects(subjects), subjects)
})
