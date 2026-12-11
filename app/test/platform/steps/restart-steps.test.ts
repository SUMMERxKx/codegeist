import { describe, expect, test, vi } from 'vitest'
import type { StepKey } from '../../../src/platform/db/step-states-port'
import { restartSteps } from '../../../src/platform/steps/restart-steps'
import { leaseMs } from '../../../src/platform/steps/run-slice'
import { fakeClock } from '../../fakes/fake-clock'
import { fakeStepStates } from '../../fakes/fake-step-states'

const first: StepKey = { handoverId: '1', phase: 'scan', step: 'scan' }
const second: StepKey = { handoverId: '1', phase: 'suggest', step: 'suggest' }

const saved = async (deps: ReturnType<typeof setup>, key: StepKey) => {
  const now = deps.clock.now()
  await deps.steps.takeLease(key, { owner: 'a', now, until: now + leaseMs })
  await deps.steps.save(key, 'a', { cursor: { at: 3 }, done: true, processed: 3 })
  await deps.steps.release(key, 'a')
}

const nothing = () => Promise.resolve()

const setup = () => ({ steps: fakeStepStates(), clock: fakeClock() })

describe('restarting steps', () => {
  test('every step starts again from nothing, and no lease is left behind', async () => {
    const deps = setup()
    await saved(deps, first)
    await saved(deps, second)

    await expect(restartSteps(deps, [first, second], nothing)).resolves.toBe(true)

    for (const key of [first, second]) {
      await expect(deps.steps.read(key)).resolves.toEqual({
        cursor: null,
        done: false,
        processed: 0,
      })
    }
    const now = deps.clock.now()
    await expect(deps.steps.takeLease(first, { owner: 'b', now, until: now + 1 })).resolves.toBe(
      true,
    )
  })

  test('a step someone is running is left alone, and so are the others', async () => {
    const deps = setup()
    await saved(deps, first)
    await saved(deps, second)
    const now = deps.clock.now()
    await deps.steps.takeLease(second, { owner: 'busy', now, until: now + leaseMs })

    const whileHeld = vi.fn(nothing)

    await expect(restartSteps(deps, [first, second], whileHeld)).resolves.toBe(false)

    expect(whileHeld).not.toHaveBeenCalled()

    await expect(deps.steps.read(first)).resolves.toMatchObject({ done: true })
    await expect(
      deps.steps.takeLease(first, { owner: 'c', now, until: now + leaseMs }),
    ).resolves.toBe(true)
  })

  test('the work done while the steps are held runs before anyone else can take them', async () => {
    const deps = setup()
    const taken: boolean[] = []

    await restartSteps(deps, [first], async () => {
      const now = deps.clock.now()
      taken.push(await deps.steps.takeLease(first, { owner: 'd', now, until: now + leaseMs }))
    })

    expect(taken).toEqual([false])
  })

  test('the leases are let go even when that work fails', async () => {
    const deps = setup()

    await expect(
      restartSteps(deps, [first], () => Promise.reject(new Error('database gone'))),
    ).rejects.toThrow('database gone')

    const now = deps.clock.now()
    await expect(
      deps.steps.takeLease(first, { owner: 'e', now, until: now + leaseMs }),
    ).resolves.toBe(true)
  })
})
