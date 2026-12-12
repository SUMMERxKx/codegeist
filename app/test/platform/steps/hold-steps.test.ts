import { describe, expect, test, vi } from 'vitest'
import type { StepKey } from '../../../src/platform/db/step-states-port'
import { holdSteps } from '../../../src/platform/steps/hold-steps'
import { leaseMs } from '../../../src/platform/steps/run-slice'
import { fakeClock } from '../../fakes/fake-clock'
import { fakeStepStates } from '../../fakes/fake-step-states'

const first: StepKey = { handoverId: '1', phase: 'scan', step: 'scan' }
const second: StepKey = { handoverId: '1', phase: 'suggest', step: 'suggest' }

const setup = () => ({ steps: fakeStepStates(), clock: fakeClock() })

const saved = async (deps: ReturnType<typeof setup>, key: StepKey) => {
  const now = deps.clock.now()
  await deps.steps.takeLease(key, { owner: 'a', now, until: now + leaseMs })
  await deps.steps.save(key, 'a', { cursor: { at: 3 }, done: false, processed: 3 })
  await deps.steps.release(key, 'a')
}

describe('holding steps', () => {
  test('the steps keep their saved places, and no lease is left behind', async () => {
    const deps = setup()
    await saved(deps, first)
    const whileHeld = vi.fn(() => Promise.resolve())

    await expect(holdSteps(deps, [first, second], whileHeld)).resolves.toBe(true)

    expect(whileHeld).toHaveBeenCalledWith(expect.any(String))
    await expect(deps.steps.read(first)).resolves.toEqual({
      cursor: { at: 3 },
      done: false,
      processed: 3,
    })
    const now = deps.clock.now()
    await expect(deps.steps.takeLease(second, { owner: 'b', now, until: now + 1 })).resolves.toBe(
      true,
    )
  })

  test('a step someone is running stops the hold before any work, and frees what was taken', async () => {
    const deps = setup()
    const now = deps.clock.now()
    await deps.steps.takeLease(second, { owner: 'busy', now, until: now + leaseMs })
    const whileHeld = vi.fn(() => Promise.resolve())

    await expect(holdSteps(deps, [first, second], whileHeld)).resolves.toBe(false)

    expect(whileHeld).not.toHaveBeenCalled()
    await expect(
      deps.steps.takeLease(first, { owner: 'c', now, until: now + leaseMs }),
    ).resolves.toBe(true)
  })

  test('the leases are let go even when the work fails', async () => {
    const deps = setup()

    await expect(
      holdSteps(deps, [first], () => Promise.reject(new Error('database gone'))),
    ).rejects.toThrow('database gone')

    const now = deps.clock.now()
    await expect(
      deps.steps.takeLease(first, { owner: 'e', now, until: now + leaseMs }),
    ).resolves.toBe(true)
  })
})
