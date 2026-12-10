import { Share } from 'react-native'

/** Opens the share sheet; a dismissed or failed share is not an error. */
export async function shareMessage(message: string): Promise<void> {
  try {
    await Share.share({ message })
  } catch {
    // nothing to show: the sheet is the only feedback
  }
}
