export const TS_TAB_ON_PAD = 14 + 22 + 6 + 16
export const TS_TAB_MIN = 36
/** How far the label of the active tab grows with the phone's font size: the bar has a fixed height. */
export const TS_TAB_LABEL_SCALE = 1.3

export type TabSlot = { width: number; x: number }

/** Reserve enough width for icon-only tabs so a long active label cannot crowd them out. */
export function tabOnWidth(barWidth: number, count: number, labelWidth: number): number {
  if (count < 2) return barWidth
  return Math.max(barWidth / count, Math.min(TS_TAB_ON_PAD + labelWidth, barWidth - (count - 1) * TS_TAB_MIN))
}

export function tabSlots(barWidth: number, count: number, active: number, labelWidth: number): TabSlot[] {
  const on = tabOnWidth(barWidth, count, labelWidth)
  const idle = count < 2 ? 0 : (barWidth - on) / (count - 1)
  return Array.from({ length: count }, (_, i) => ({
    width: i === active ? on : idle,
    x: i <= active ? i * idle : (i - 1) * idle + on,
  }))
}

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
