/** Parse the RPC's length-prefixed memo format and exclude failed transactions from recovery. */
export function findMemoSignature(
  infos: { err?: unknown; memo: string | null; signature: string }[],
  memo: string,
): string | null {
  const has = (field: string) => field.split('; ').some((part) => part.replace(/^\[\d+\] /, '') === memo)
  return infos.find((info) => info.err == null && info.memo !== null && has(info.memo))?.signature ?? null
}
