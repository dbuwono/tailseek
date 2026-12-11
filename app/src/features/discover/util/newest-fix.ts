/** Compare request start times so a slow, stale fix cannot overwrite a newer one. */
export function newestFix<T extends { at: number }>(current: T | null | undefined, next: T): T {
  return current && current.at > next.at ? current : next
}
