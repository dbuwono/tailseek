import type { Quest, QuestId } from '@tailseek/sdk'

/** The quest list with one quest's progress replaced; the same list when the quest is not in it. */
export function applyQuest(quests: Quest[], questId: QuestId, progress: number): Quest[] {
  return quests.map((q) => (q.id === questId ? { ...q, progress } : q))
}

/** True when the quest has reached its target. */
export function isDone(quest: Pick<Quest, 'progress' | 'target'>): boolean {
  return quest.progress >= quest.target
}

/**
 * True the first time a quest of a room is reported done. `seen` remembers `roomId:questId`, so a repeated message
 * does not earn the badge again.
 */
export function earnedOnce(seen: Set<string>, roomId: string, quest: Quest | undefined, progress: number): boolean {
  if (!quest || !isDone({ progress, target: quest.target })) return false
  const key = `${roomId}:${quest.id}`
  if (seen.has(key)) return false
  seen.add(key)
  return true
}

/** Marks the quests that are already done as seen, so only a later completion earns a toast. */
export function seedDone(seen: Set<string>, roomId: string, quests: Quest[]): void {
  for (const q of quests) if (isDone(q)) seen.add(`${roomId}:${q.id}`)
}

/** The badge toast: title "BADGE" or "BADGES", text "A" or "A, B". */
export function earnedToast(labels: string[]): { text: string; title: string } {
  return { text: labels.join(', '), title: labels.length === 1 ? 'BADGE' : 'BADGES' }
}
