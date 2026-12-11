import { sqlState } from './db'

/** Catch background failures so an unawaited task cannot crash the server or log user data. */
export type Tasks = {
  run(label: string, task: () => Promise<unknown>): void
  later(label: string, ms: number, task: () => Promise<unknown>): void
  /** Runs `task` every `ms`, counted from the end of the last run: two runs never overlap, and a failure skips one. */
  every(label: string, ms: number, task: () => Promise<unknown>): void
  settle(): Promise<void>
  stop(): void
}

/** Log only error metadata because error messages can contain wallet addresses or tokens. */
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

/** Claim work before awaiting so simultaneous callers cannot start duplicate requests. */
export function once<T>(inflight: Map<string, Promise<T>>, key: string, work: () => Promise<T>): Promise<T> {
  const running = inflight.get(key)
  if (running) return running
  const next = work().finally(() => {
    if (inflight.get(key) === next) inflight.delete(key)
  })
  inflight.set(key, next)
  return next
}
