/** The least clear space under a modal sheet's last item when the system reports a thin or no bottom inset. */
export const SHEET_MIN_BELOW = 24

/**
 * The space a sheet keeps under its content, on top of its 16 dp padding: none with the keyboard open; the tab bar's
 * room for a sheet inside the tabs; for a modal the bottom inset, never under `SHEET_MIN_BELOW`, so a button does not
 * sit on the gesture bar.
 */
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
