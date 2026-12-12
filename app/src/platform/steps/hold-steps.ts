import { randomUUID } from 'node:crypto'
import type { StepKey } from '../db/step-states-port'
import { leaseMs, type StepDeps } from './run-slice'

export const holdSteps = async (
  { steps, clock }: StepDeps,
  keys: StepKey[],
  whileHeld: (owner: string) => Promise<void>,
): Promise<boolean> => {
  const owner = randomUUID()
  const now = clock.now()
  const held: StepKey[] = []
  try {
    for (const key of keys) {
      if (!(await steps.takeLease(key, { owner, now, until: now + leaseMs }))) return false
      held.push(key)
    }
    await whileHeld(owner)
    return true
  } finally {
    for (const key of held) await steps.release(key, owner)
  }
}
