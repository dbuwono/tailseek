import * as Haptics from 'expo-haptics'

const quiet = () => undefined

export function tapSelection() {
  try {
    Haptics.selectionAsync().catch(quiet)
  } catch {}
}

export function tapLight() {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(quiet)
  } catch {}
}

export function tapWarning() {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(quiet)
  } catch {}
}

export function tapSuccess() {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(quiet)
  } catch {}
}
