type Gate = {
  added: boolean
  hosted: boolean
  members: readonly { demo: boolean }[]
  on: boolean
  status: string
}

export function canAddDemoCrew({ added, hosted, members, on, status }: Gate): boolean {
  return hosted && on && status === 'open' && !added && !members.some((m) => m.demo)
}
