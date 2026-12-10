import { sqlState } from './db'

/**
 * Every piece of work that no request awaits: the room record, the metrics build and its retry, the sweep, Fear &
 * Greed, and the demo timers. Each of these awaits the database, so a synchronous try/catch no longer catches its
 * failure. `Tasks` catches every rejection and logs its kind only (no user data reaches the log), so no rejection
 * escapes and no timer stops the server. It also knows what still runs, so a test waits for it (`settle`) and drops
 * the waiting timers (`stop`) before the next test empties the database: no write of one test lands in the next.
 */
export type Tasks = {
  /** Starts `task` now; the caller does not wait. */
  run(label: string, task: () => Promise<unknown>): void
  /** Starts `task` after `ms`. */
  later(label: string, ms: number, task: () => Promise<unknown>): void
  /** Runs `task` every `ms`, counted from the end of the last run: two runs never overlap, and a failure skips one. */
  every(label: string, ms: number, task: () => Promise<unknown>): void
  /** Resolves when no task runs, also the tasks that running tasks started. */
  settle(): Promise<void>
  /** Clears every waiting timer and drops each task that starts after it. Tests call it after each test. */
  stop(): void
}

/**
 * The kind of a failure only: its name, and for a database error its SQLSTATE and constraint, so a lock timeout
 * (55P03), a statement timeout (57014) and a lost connection read apart. A message can hold an address or a token.
 */
export const kindOf = (error: unknown) => {
  const state = sqlState(error)
  const name = error instanceof Error ? error.name : 'unknown'
  return state ? `${name} ${state} ${(error as { constraint?: string }).constraint ?? ''}`.trimEnd() : name
}

export function createTasks(): Tasks {
  const running = new Set<Promise<unknown>>()
  const timers = new Set<Timer>()
  let stopped = false

  const run = (label: string, task: () => Promise<unknown>) => {
    if (stopped) return
    const done: Promise<unknown> = Promise.resolve()
      .then(task)
      .catch((error: unknown) => console.error(`${label} failed: ${kindOf(error)}`))
      .finally(() => running.delete(done))
    running.add(done)
  }

  const later = (label: string, ms: number, task: () => Promise<unknown>) => {
    if (stopped) return
    const timer = setTimeout(() => {
      timers.delete(timer)
      run(label, task)
    }, ms)
    timers.add(timer)
  }

  const every = (label: string, ms: number, task: () => Promise<unknown>) =>
    later(label, ms, () => task().finally(() => every(label, ms, task)))

  return {
    run,
    later,
    every,
    async settle() {
      while (running.size > 0) await Promise.all(running)
    },
    stop() {
      stopped = true
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
    },
  }
}

/**
 * Single flight: the first caller for `key` claims it in the same tick, before any `await`, and every caller until it
 * settles gets the same promise. A claim after an `await` is no claim: two callers that both awaited a database read
 * before the map check would both start the work. The entry goes when the promise settles, so a failure is not kept.
 */
export function once<T>(inflight: Map<string, Promise<T>>, key: string, work: () => Promise<T>): Promise<T> {
  const running = inflight.get(key)
  if (running) return running
  const next = work().finally(() => {
    if (inflight.get(key) === next) inflight.delete(key)
  })
  inflight.set(key, next)
  return next
}
