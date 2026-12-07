# Contributing

Rules for anyone, human or agent, who changes this repo.

## Branches

- Never push to `main`. Make a branch, push it, and merge it through a pull request.
- A change to the API contract (`docs/SPEC.md`, section 7) needs the approval of both team members.

## Commits

- Use Conventional Commits: `type(scope): description`. Types: `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`,
  `refactor`, `revert`, `style`, `test`. The scope is lowercase. Example: `feat(rooms): add the join check`.
- `npm run commits` checks every commit of the branch against `origin/main`. CI runs it on every push.
- Do not add `Co-Authored-By` trailers or AI attribution lines to commits or pull requests.

## Checks

- Run `npm run ci` before you open a pull request. CI runs the same command on every push to a branch other than
  `main`.

## Secrets

- Never commit a key. The Coingecko key lives only in the backend environment, never in the app.
- `.env` files are in `.gitignore`. An `.env.example` lists the variable names with no real values.

## Spec

- `docs/SPEC.md` is the design. Change it in the same pull request as the code that needs the change.
