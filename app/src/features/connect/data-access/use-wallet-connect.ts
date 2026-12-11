import { useState } from 'react'

import { describeConnectError } from '@/features/connect/util/connect-error'

type ConnectProblem = ReturnType<typeof describeConnectError>

export function useWalletConnect(connect: () => Promise<unknown>) {
  const [connecting, setConnecting] = useState(false)
  const [problem, setProblem] = useState<ConnectProblem | null>(null)

  async function handleConnect() {
    setProblem(null)
    setConnecting(true)
    try {
      await connect()
    } catch (error) {
      setProblem(describeConnectError(error))
    } finally {
      setConnecting(false)
    }
  }

  return { connecting, handleConnect, problem }
}
