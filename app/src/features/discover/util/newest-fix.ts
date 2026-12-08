/** Keeps the fix whose request started last, so a slow older request cannot replace a newer fix. */
export function newestFix<T extends { at: number }>(current: T | null | undefined, next: T): T {
  return current && current.at > next.at ? current : next
}
