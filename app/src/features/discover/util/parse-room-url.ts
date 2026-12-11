export function parseRoomUrl(url: string, base: string): string | null {
  try {
    const u = new URL(url)
    if (u.origin !== new URL(base).origin) return null
    return /^\/r\/([A-Za-z0-9_-]+)\/?$/.exec(u.pathname)?.[1] ?? null
  } catch {
    return null
  }
}

export function parseRoomLink(url: string, base: string): string | null {
  return /^tailseek:\/\/r\/([A-Za-z0-9_-]+)\/?$/.exec(url)?.[1] ?? parseRoomUrl(url, base)
}

export const isRoomId = (id: string) => /^[0-9a-f]{32}$/.test(id)
