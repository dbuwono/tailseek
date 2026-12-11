import { Share } from 'react-native'

export async function shareMessage(message: string): Promise<void> {
  try {
    await Share.share({ message })
  } catch {}
}
