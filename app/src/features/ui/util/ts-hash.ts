/** FNV-1a, 32 bit: a stable unsigned number from a string, for picking a look from an address or a room ID. */
export function tsHash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}
