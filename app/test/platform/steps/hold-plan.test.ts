import { describe, expect, test, vi } from 'vitest'
import {
  holdPlan,
  holdPlanForSlice,
  isSettled,
  planHoldKey,
  planRevision,
  planWaitMs,
} from '../../../src/platform/steps/hold-plan'
import { leaseMs } from '../../../src/platform/steps/run-slice'
import { fakeClock } from '../../fakes/fake-clock'
import { fakeStepStates } from '../../fakes/fake-step-states'

const setup = () => ({ steps: fakeStepStates(), clock: fakeClock() })

type Deps = ReturnType<typeof setup>

const heldElsewhere = ({ steps, clock }: Deps, forMs: number) =>
  steps.takeLease(planHoldKey('1'), {
    owner: 'someone',
    now: clock.now(),
    until: clock.now() + forMs,
  })

const leftHalfWritten = async (deps: Deps) => {
  await heldElsewhere(deps, leaseMs)
  await deps.steps.save(planHoldKey('1'), 'someone', { cursor: {}, done: false, processed: 1 })
  await deps.steps.release(planHoldKey('1'), 'someone')
}

describe('holding the plan', () => {
  test('a change moves the revision on, is unsettled while it is written, and settled after', async () => {
    const deps = setup()
    const during: number[] = []

    await holdPlan(deps, '1', (plan) =>
      plan.change(async () => {
        during.push(await planRevision(deps.steps, '1'))
      }),
    )

    expect(during.map(isSettled)).toEqual([false])
    await expect(planRevision(deps.steps, '1')).resolves.toBe(2)
  })

  test('work that changes nothing leaves the revision alone, so a review stays good', async () => {
    const deps = setup()

    await expect(holdPlan(deps, '1', ({ revision }) => Promise.resolve(revision))).resolves.toBe(0)

    await expect(planRevision(deps.steps, '1')).resolves.toBe(0)
  })

  test('a change that fails may have written something, so the revision still moves on', async () => {
    const deps = setup()
    const failing = holdPlan(deps, '1', (plan) =>
      plan.change(() => Promise.reject(new Error('lost'))),
    )

    await expect(failing).rejects.toThrow('lost')
    await expect(planRevision(deps.steps, '1')).resolves.toBe(2)
  })

  test('changes inside a change count as one', async () => {
    const deps = setup()

    await holdPlan(deps, '1', (plan) => plan.change(() => plan.change(() => Promise.resolve())))

    await expect(planRevision(deps.steps, '1')).resolves.toBe(2)
  })

  test('a plan a crash left half written is settled by whoever holds it next', async () => {
    const deps = setup()
    await leftHalfWritten(deps)
    expect(isSettled(await planRevision(deps.steps, '1'))).toBe(false)

    await expect(holdPlan(deps, '1', ({ revision }) => Promise.resolve(revision))).resolves.toBe(1)

    await expect(planRevision(deps.steps, '1')).resolves.toBe(2)
  })

  test('a held plan is waited for, then worked on', async () => {
    const deps = setup()
    await heldElsewhere(deps, planWaitMs / 2)

    await expect(holdPlan(deps, '1', () => Promise.resolve('done'))).resolves.toBe('done')
  })

  test('a plan held for too long is a conflict, and nothing is written', async () => {
    const deps = setup()
    await heldElsewhere(deps, leaseMs)
    const work = vi.fn(() => Promise.resolve())

    await expect(holdPlan(deps, '1', work)).rejects.toMatchObject({ code: 'CONFLICT' })

    expect(work).not.toHaveBeenCalled()
  })

  test('a holder that lost its place is stopped before it writes', async () => {
    const deps = setup()
    const write = vi.fn(() => Promise.resolve())

    const late = holdPlan(deps, '1', async (plan) => {
      deps.clock.advance(leaseMs + 1)
      await heldElsewhere(deps, leaseMs)
      await plan.change(write)
    })

    await expect(late).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(write).not.toHaveBeenCalled()
  })

  test('a slice does not wait: it answers busy while the plan is held, and runs when it is free', async () => {
    const deps = setup()
    const slice = vi.fn(() => Promise.resolve({ state: 'done' as const, done: 1, total: 1 }))
    await heldElsewhere(deps, leaseMs)

    await expect(holdPlanForSlice(deps, '1', slice)).resolves.toEqual({ state: 'busy' })
    expect(slice).not.toHaveBeenCalled()

    await deps.steps.release(planHoldKey('1'), 'someone')
    await expect(holdPlanForSlice(deps, '1', slice)).resolves.toMatchObject({ state: 'done' })
    await expect(planRevision(deps.steps, '1')).resolves.toBe(2)
  })
})
