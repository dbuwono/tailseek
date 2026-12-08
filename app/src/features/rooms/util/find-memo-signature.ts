/** The signature of the first transaction whose memo is `memo`; the RPC writes memos as `[length] text`, joined by `; `. */
export function findMemoSignature(infos: { memo: string | null; signature: string }[], memo: string): string | null {
  const has = (field: string) => field.split('; ').some((part) => part.replace(/^\[\d+\] /, '') === memo)
  return infos.find((info) => info.memo !== null && has(info.memo))?.signature ?? null
}
