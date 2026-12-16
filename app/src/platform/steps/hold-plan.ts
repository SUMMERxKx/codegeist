import { AppError } from '../../shared/errors'
import type { Step } from '../../shared/step'
import type { StepKey, StepStatesPort } from '../db/step-states-port'
import { holdSteps } from './hold-steps'
import type { StepDeps } from './run-slice'

export const planHoldKey = (handoverId: string): StepKey => ({
  handoverId,
  phase: 'plan',
  step: 'write',
})

export const planWaitMs = 10_000
const planRetryMs = 250

// The revision is odd from just before a change is written until just after. A plan read in
// between, or left half written by a crash, therefore never carries a revision anyone can approve.
export const isSettled = (revision: number): boolean => revision % 2 === 0

export const planRevision = async (steps: StepStatesPort, handoverId: string): Promise<number> =>
  (await steps.read(planHoldKey(handoverId)))?.processed ?? 0

export type PlanHold = {
  revision: number
  change: <Answer>(write: () => Promise<Answer>) => Promise<Answer>
}

const holdFor = async (
  { steps }: StepDeps,
  handoverId: string,
  owner: string,
): Promise<PlanHold> => {
  const revision = await planRevision(steps, handoverId)
  let current = revision
  const save = async (next: number) => {
    const saved = { cursor: { version: 1 }, done: isSettled(next), processed: next }
    if (!(await steps.save(planHoldKey(handoverId), owner, saved))) throw new AppError('CONFLICT')
    current = next
  }
  const settle = () => save(current + 1)
  if (!isSettled(revision)) await settle()
  return {
    revision,
    change: async (write) => {
      if (!isSettled(current)) return write()
      await save(current + 1)
      try {
        return await write()
      } finally {
        await settle()
      }
    },
  }
}

const tryToHold = async <Answer>(
  deps: StepDeps,
  handoverId: string,
  work: (plan: PlanHold) => Promise<Answer>,
): Promise<{ answer: Answer } | undefined> => {
  let done: { answer: Answer } | undefined
  await holdSteps(deps, [planHoldKey(handoverId)], async (owner) => {
    done = { answer: await work(await holdFor(deps, handoverId, owner)) }
  })
  return done
}

export const holdPlan = async <Answer>(
  deps: StepDeps,
  handoverId: string,
  work: (plan: PlanHold) => Promise<Answer>,
): Promise<Answer> => {
  const giveUpAt = deps.clock.now() + planWaitMs
  for (;;) {
    const done = await tryToHold(deps, handoverId, work)
    if (done !== undefined) return done.answer
    if (deps.clock.now() >= giveUpAt) throw new AppError('CONFLICT')
    await deps.clock.pause(planRetryMs)
  }
}

// A slice never waits: the screen asks again by itself when it is told someone else is working.
export const holdPlanForSlice = async (
  deps: StepDeps,
  handoverId: string,
  slice: () => Promise<Step>,
): Promise<Step> =>
  (await tryToHold(deps, handoverId, (plan) => plan.change(slice)))?.answer ?? { state: 'busy' }
