import * as Haptics from 'expo-haptics'

const quiet = () => undefined

/** The tick of a selection that changed: a tab, a chip, a segment. It does nothing where haptics are missing or fail. */
export function tapSelection() {
  try {
    Haptics.selectionAsync().catch(quiet)
  } catch {}
}

/** A light tap for an action that starts something, e.g. the scan button. It does nothing where haptics are missing or fail. */
export function tapLight() {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(quiet)
  } catch {}
}

/** The buzz before something that cannot be undone goes ahead: a room left or ended. It does nothing where haptics are missing or fail. */
export function tapWarning() {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(quiet)
  } catch {}
}

/** The buzz of a success moment: a room created or joined, a handshake sealed. It does nothing where haptics are missing or fail. */
export function tapSuccess() {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(quiet)
  } catch {}
}
