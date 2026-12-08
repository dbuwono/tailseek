import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

/** True when the user asked the system to reduce motion; endless loops stand still then. */
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false)
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce)
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce)
    return () => sub.remove()
  }, [])
  return reduce
}
