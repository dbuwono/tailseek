import { useEffect, useState } from 'react'
import { Keyboard } from 'react-native'

/**
 * True while the software keyboard is up; it then covers the gesture bar, so a bottom bar drops that inset. The legacy
 * pixel sheet keeps its own copy until the pixel kit goes.
 */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true))
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return open
}
