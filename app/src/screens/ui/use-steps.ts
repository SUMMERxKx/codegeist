import { useCallback, useEffect, useRef, useState } from 'react'
import type { Step } from '../../shared/step'
import { callBackend } from './call-backend'

export type StepsView = { state: 'idle' } | Step

export const busyRetryMs = 3_000
const longestWaitMs = 3_600_000

const waitBeforeAsking = (step: Step, now: number): number | undefined => {
  switch (step.state) {
    case 'running':
      return 0
    case 'paused':
      return Math.min(longestWaitMs, Math.max(0, Date.parse(step.until) - now))
    case 'busy':
      return busyRetryMs
    case 'done':
    case 'failed':
      return undefined
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const useSteps = (
  resolverName: string,
  onSettled: () => void,
  payload?: Record<string, string>,
): { view: StepsView; start: () => void } => {
  const [view, setView] = useState<StepsView>({ state: 'idle' })
  const open = useRef(true)

  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])

  const run = useCallback(async () => {
    for (;;) {
      const answer = await callBackend<Step>(resolverName, payload)
      if (!open.current) return
      const step: Step = answer.ok ? answer.value : { state: 'failed', code: answer.code }
      setView(step)
      const wait = waitBeforeAsking(step, Date.now())
      if (wait === undefined) {
        onSettled()
        return
      }
      if (wait > 0) await pause(wait)
    }
  }, [resolverName, onSettled, payload])

  const start = useCallback(() => {
    setView({ state: 'running', done: 0, total: 0 })
    void run()
  }, [run])

  return { view, start }
}
