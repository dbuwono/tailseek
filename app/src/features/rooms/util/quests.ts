import type { Quest, QuestId } from '@tailseek/sdk'

export function applyQuest(quests: Quest[], questId: QuestId, progress: number): Quest[] {
  return quests.map((q) => (q.id === questId ? { ...q, progress } : q))
}

export function isDone(quest: Pick<Quest, 'progress' | 'target'>): boolean {
  return quest.progress >= quest.target
}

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

export function earnedToast(labels: string[]): { text: string; title: string } {
  return { text: labels.join(', '), title: labels.length === 1 ? 'BADGE' : 'BADGES' }
}
