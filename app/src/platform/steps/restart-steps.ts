import type { StepKey } from '../db/step-states-port'
import { holdSteps } from './hold-steps'
import type { StepDeps } from './run-slice'

export const restartSteps = (
  deps: StepDeps,
  keys: StepKey[],
  whileHeld: () => Promise<void>,
): Promise<boolean> =>
  holdSteps(deps, keys, async (owner) => {
    for (const key of keys)
      await deps.steps.save(key, owner, { cursor: null, done: false, processed: 0 })
    await whileHeld()
  })
