# Contributing

Rules for anyone, human or agent, who changes this repo.

## Layout

This is a monorepo with independent folders. Each folder has its own `package.json`, lockfile and checks. There are no
workspaces and no shared package.

- `app/`: the Expo app, scaffolded from the Solana Mobile `expo-kit-wallet` template.
- `backend/`: the Bun + Hono service. It holds the Coingecko key.
- `docs/SPEC.md`: the design.
- `scripts/commit-lint.mjs`: the commit check for the whole repo.

## Branches

- Never push to `main`. Make a branch, push it, and merge it through a pull request.
- A change to the API contract (`docs/SPEC.md`, section 7) needs the approval of both team members.

## Commits

- Use Conventional Commits: `type(scope): description`. Types: `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`,
  `refactor`, `revert`, `style`, `test`. The scope is lowercase. Example: `feat(rooms): add the join check`.
- `node scripts/commit-lint.mjs`, run from the repo root, checks every commit of the branch against `origin/main`. CI
  runs it on every push.
- Do not add `Co-Authored-By` trailers or AI attribution lines to commits or pull requests.

## Checks

- Run the checks of each folder you changed before you open a pull request: `npm run ci` in `app/`. CI runs the same
  command on every push to a branch other than `main`.

## Secrets

- Never commit a key. The Coingecko key lives only in the backend environment, never in the app.
- `.env` files are in `.gitignore`. An `.env.example` lists the variable names with no real values.

## Spec

- `docs/SPEC.md` is the design. Change it in the same pull request as the code that needs the change.
