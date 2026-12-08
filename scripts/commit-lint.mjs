import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const conventionalCommit =
  /^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([a-z0-9-]+\))?!?: \S/

export const invalidSubjects = (subjects) => subjects.filter((subject) => !conventionalCommit.test(subject))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = process.argv[2] ?? 'origin/main'
  const log = execFileSync('git', ['log', `${base}..HEAD`, '--no-merges', '--format=%s'], { encoding: 'utf8' })
  const invalid = invalidSubjects(log.split('\n').filter(Boolean))
  for (const subject of invalid)
    console.error(
      `::error::Not a Conventional Commit: "${subject}". Use type(scope): description, see https://www.conventionalcommits.org`,
    )
  if (invalid.length) process.exit(1)
  console.log('Every commit on this branch is a Conventional Commit.')
}
