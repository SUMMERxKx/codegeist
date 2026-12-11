import { randomUUID } from 'node:crypto'
import type { StepKey } from '../db/step-states-port'
import { leaseMs, type StepDeps } from './run-slice'

export const restartSteps = async (
  { steps, clock }: StepDeps,
  keys: StepKey[],
  whileHeld: () => Promise<void>,
): Promise<boolean> => {
  const owner = randomUUID()
  const now = clock.now()
  const held: StepKey[] = []
  try {
    for (const key of keys) {
      if (!(await steps.takeLease(key, { owner, now, until: now + leaseMs }))) return false
      held.push(key)
    }
    for (const key of keys)
      await steps.save(key, owner, { cursor: null, done: false, processed: 0 })
    await whileHeld()
    return true
  } finally {
    for (const key of held) await steps.release(key, owner)
  }
}
