/** What the active capsule adds around its label: 14 dp, the 22 dp icon, 6 dp, then the label and 16 dp. */
export const TS_TAB_ON_PAD = 14 + 22 + 6 + 16
/** The narrowest an icon-only tab may get: a full touch target. */
export const TS_TAB_MIN = 44

export type TabSlot = { width: number; x: number }

/**
 * The width of the active capsule in a bar `barWidth` wide with `count` tabs: as wide as its label needs, but never so
 * wide that an icon-only tab falls under `TS_TAB_MIN`. A lone tab fills the bar.
 */
export function tabOnWidth(barWidth: number, count: number, labelWidth: number): number {
  if (count < 2) return barWidth
  return Math.max(TS_TAB_MIN, Math.min(TS_TAB_ON_PAD + labelWidth, barWidth - (count - 1) * TS_TAB_MIN))
}

/** Where each tab sits: the active one takes `tabOnWidth`, the others share the rest evenly. */
export function tabSlots(barWidth: number, count: number, active: number, labelWidth: number): TabSlot[] {
  const on = tabOnWidth(barWidth, count, labelWidth)
  const idle = count < 2 ? 0 : (barWidth - on) / (count - 1)
  return Array.from({ length: count }, (_, i) => ({
    width: i === active ? on : idle,
    x: i <= active ? i * idle : (i - 1) * idle + on,
  }))
}
