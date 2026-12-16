import { describe, expect, test } from 'vitest'
import {
  leaseMs,
  runSlice,
  sliceBudgetMs,
  type StepJob,
} from '../../../src/platform/steps/run-slice'
import { AppError } from '../../../src/shared/errors'
import { fakeClock } from '../../fakes/fake-clock'
import { consentRequired } from '../../fakes/failures'
import { fakeStepStates } from '../../fakes/fake-step-states'

type Count = { at: number }

const key = { handoverId: '0', phase: 'test', step: 'count' }

const counting = (to: number, perSlice = 1): StepJob<Count> & { begun: unknown[] } => {
  const begun: unknown[] = []
  return {
    key,
    begun,
    begin: (saved) => {
      begun.push(saved)
      return Promise.resolve((saved?.cursor as Count | undefined) ?? { at: 0 })
    },
    slice: (cursor) => {
      const at = Math.min(to, cursor.at + perSlice)
      return Promise.resolve({ cursor: { at }, done: at, total: to, finished: at === to })
    },
  }
}

const failing = (error: Error): StepJob<Count> => ({
  key,
  begin: () => Promise.resolve({ at: 0 }),
  slice: () => Promise.reject(error),
})

const deps = () => ({ steps: fakeStepStates(), clock: fakeClock() })

describe('step runner', () => {
  test('a slice saves its place and answers running with its progress', async () => {
    const run = deps()

    await expect(runSlice(run, counting(3))).resolves.toEqual({
      state: 'running',
      done: 1,
      total: 3,
    })
    await expect(run.steps.read(key)).resolves.toEqual({
      cursor: { at: 1 },
      done: false,
      processed: 1,
    })
  })

  test('each slice starts from the saved place, and the last answers done', async () => {
    const run = deps()
    const job = counting(2)

    await runSlice(run, job)
    await expect(runSlice(run, job)).resolves.toEqual({ state: 'done', done: 2, total: 2 })
    expect(job.begun).toEqual([undefined, { cursor: { at: 1 }, done: false, processed: 1 }])
    await expect(run.steps.read(key)).resolves.toMatchObject({ done: true })
  })

  test('a second runner is told busy while a slice holds the lease, and does nothing', async () => {
    const run = deps()
    const now = run.clock.now()
    await run.steps.takeLease(key, { owner: 'other tab', now, until: now + leaseMs })
    const job = counting(3)

    await expect(runSlice(run, job)).resolves.toEqual({ state: 'busy' })
    expect(job.begun).toEqual([])
  })

  test('a lease left by a closed tab frees itself after a minute', async () => {
    const run = deps()
    const now = run.clock.now()
    await run.steps.takeLease(key, { owner: 'closed tab', now, until: now + leaseMs })
    run.clock.advance(leaseMs + 1)

    await expect(runSlice(run, counting(3))).resolves.toMatchObject({ state: 'running' })
  })

  test('the lease is released after every slice, so the next one runs at once', async () => {
    const run = deps()

    await runSlice(run, counting(3))

    await expect(runSlice(run, counting(3))).resolves.toMatchObject({ state: 'running', done: 2 })
  })

  test('a slice has time until its budget is spent', async () => {
    const run = deps()
    const seen: boolean[] = []
    const job: StepJob<Count> = {
      key,
      begin: () => Promise.resolve({ at: 0 }),
      slice: (cursor, hasTime) => {
        seen.push(hasTime())
        run.clock.advance(sliceBudgetMs)
        seen.push(hasTime())
        return Promise.resolve({ cursor, done: 0, total: 1, finished: false })
      },
    }

    await runSlice(run, job)

    expect(seen).toEqual([true, false])
  })

  test.each([
    ['rate limited, with the wait Jira named', new AppError('RATE_LIMITED', 30), 30],
    ['rate limited, with no wait named', new AppError('RATE_LIMITED'), 60],
    ['a short outage with a wait named', new AppError('PRODUCT_UNAVAILABLE', 5), 5],
  ])('%s pauses until the wait is over', async (_case, error, seconds) => {
    const run = deps()
    const now = run.clock.now()

    await expect(runSlice(run, failing(error))).resolves.toEqual({
      state: 'paused',
      until: new Date(now + seconds * 1000).toISOString(),
    })
  })

  test.each([
    ['an outage with no wait named', new AppError('PRODUCT_UNAVAILABLE'), 'PRODUCT_UNAVAILABLE'],
    ['a refusal', new AppError('NOT_ALLOWED'), 'NOT_ALLOWED'],
  ])('%s fails with its code and frees the lease', async (_case, error, code) => {
    const run = deps()

    await expect(runSlice(run, failing(error))).resolves.toEqual({ state: 'failed', code })
    await expect(runSlice(run, counting(1))).resolves.toMatchObject({ state: 'done' })
  })

  test('consent needed is passed to Forge, and the lease is still freed', async () => {
    const run = deps()

    await expect(runSlice(run, failing(consentRequired()))).rejects.toMatchObject({
      name: 'NEEDS_AUTHENTICATION_ERR',
    })
    await expect(runSlice(run, counting(1))).resolves.toMatchObject({ state: 'done' })
  })
})

describe('step runner, saving its place', () => {
  test('the place is saved as soon as the job begins, before any work that could crash', async () => {
    const run = deps()
    const job: StepJob<Count> = {
      key,
      begin: () => Promise.resolve({ at: 7 }),
      slice: () => Promise.reject(new Error('Forge function timed out')),
    }

    await expect(runSlice(run, job)).rejects.toThrow('timed out')

    await expect(run.steps.read(key)).resolves.toEqual({
      cursor: { at: 7 },
      done: false,
      processed: 0,
    })
  })

  test('a checkpoint is kept even when the slice then fails', async () => {
    const run = deps()
    const job: StepJob<Count> = {
      ...counting(3),
      slice: async (_cursor, _hasTime, checkpoint) => {
        await checkpoint({ at: 2 })
        throw new Error('lost')
      },
    }

    await expect(runSlice(run, job)).rejects.toThrow('lost')

    await expect(run.steps.read(key)).resolves.toMatchObject({ cursor: { at: 2 }, done: false })
  })

  test('a checkpoint that cannot be saved stops the slice', async () => {
    const run = deps()
    const job: StepJob<Count> = {
      ...counting(3),
      slice: async (cursor, _hasTime, checkpoint) => {
        const later = run.clock.now() + leaseMs + 1
        await run.steps.takeLease(key, { owner: 'b', now: later, until: later + leaseMs })
        await checkpoint({ at: 2 })
        return { cursor, done: 3, total: 3, finished: true }
      },
    }

    await expect(runSlice(run, job)).resolves.toEqual({ state: 'failed', code: 'CONFLICT' })
  })

  test('a slice waiting on a product says when to ask again, and keeps its place', async () => {
    const run = deps()
    const job: StepJob<Count> = {
      ...counting(3),
      slice: () =>
        Promise.resolve({
          cursor: { at: 1 },
          done: 1,
          total: 3,
          finished: false,
          pauseSeconds: 15,
        }),
    }

    await expect(runSlice(run, job)).resolves.toEqual({
      state: 'paused',
      until: new Date(run.clock.now() + 15_000).toISOString(),
    })
    await expect(run.steps.read(key)).resolves.toMatchObject({ cursor: { at: 1 } })
  })
})
