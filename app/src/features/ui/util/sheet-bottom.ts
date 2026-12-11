export const SHEET_MIN_BELOW = 24

/** Keep modal controls clear of the gesture bar even when the reported inset is small. */
export function sheetBottom({
  insetBottom,
  keyboard,
  modal,
  tabBarSpace,
}: {
  insetBottom: number
  keyboard: boolean
  modal: boolean
  tabBarSpace: number
}): number {
  if (keyboard) return 0
  if (modal) return Math.max(insetBottom, SHEET_MIN_BELOW)
  return tabBarSpace || Math.max(insetBottom, SHEET_MIN_BELOW)
}
