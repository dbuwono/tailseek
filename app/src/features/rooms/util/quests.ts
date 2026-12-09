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
