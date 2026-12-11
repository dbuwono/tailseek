/** What the active capsule adds around its label: 14 dp, the 22 dp icon, 6 dp, then the label and 16 dp. */
export const TS_TAB_ON_PAD = 14 + 22 + 6 + 16
/** The narrowest an icon-only tab may get: the 22 dp icon with 7 dp on each side. The tab is 48 dp tall. */
export const TS_TAB_MIN = 36
/** How far the label of the active tab grows with the phone's font size: the bar has a fixed height. */
export const TS_TAB_LABEL_SCALE = 1.3

export type TabSlot = { width: number; x: number }

/**
 * The width of the active capsule in a bar `barWidth` wide with `count` tabs: as wide as its label needs, but never so
 * wide that an icon-only tab falls under `TS_TAB_MIN`, and never under an even share of the bar (so the tabs always
 * add up to the bar, however many there are). A lone tab fills the bar.
 */
export function tabOnWidth(barWidth: number, count: number, labelWidth: number): number {
  if (count < 2) return barWidth
  return Math.max(barWidth / count, Math.min(TS_TAB_ON_PAD + labelWidth, barWidth - (count - 1) * TS_TAB_MIN))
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

/**
 * The layout of the bar once it can be known: the slot of every tab, and the capsule width each tab would take as the
 * active one. Null until the bar and every label are measured; the bar then shows its tabs in even shares.
 */
export function tabLayout(
  barWidth: number,
  labelWidths: readonly (number | undefined)[],
  active: number,
): { onWidths: number[]; slots: TabSlot[] } | null {
  const count = labelWidths.length
  if (!(barWidth > 0) || !labelWidths.every((w) => w !== undefined)) return null
  return {
    onWidths: labelWidths.map((w) => tabOnWidth(barWidth, count, w)),
    slots: tabSlots(barWidth, count, active, labelWidths[active] ?? 0),
  }
}

/** Only a tab root shows the bar: a pushed screen needs the whole height. */
export const isTabRoot = (pathname: string) => ['/', '/explore', '/feed', '/me'].includes(pathname)

/** By stack screen name, so a root under a pushed screen still counts as one. */
export const isTabRootScreen = (name: string) => name === 'index' || name === 'explore'
