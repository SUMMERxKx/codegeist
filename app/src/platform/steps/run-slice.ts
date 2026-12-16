import { randomUUID } from 'node:crypto'
import type { Clock } from '../../shared/clock'
import { AppError } from '../../shared/errors'
import type { Step } from '../../shared/step'
import type { SavedStep, StepKey, StepStatesPort } from '../db/step-states-port'

export type SliceResult<Cursor> = {
  cursor: Cursor
  done: number
  total: number
  finished: boolean
  pauseSeconds?: number
}

// Saves the place in the middle of a slice. It throws when the place could not be saved, so a
// product call that must be remembered is never made after it fails.
export type Checkpoint<Cursor> = (cursor: Cursor) => Promise<void>

export type StepJob<Cursor> = {
  key: StepKey
  begin: (saved: SavedStep | undefined) => Promise<Cursor>
  slice: (
    cursor: Cursor,
    hasTime: () => boolean,
    checkpoint: Checkpoint<Cursor>,
  ) => Promise<SliceResult<Cursor>>
}

export type StepDeps = { steps: StepStatesPort; clock: Clock }

export const sliceBudgetMs = 8_000
export const leaseMs = 60_000
const defaultPauseSeconds = 60

const pauseSecondsFor = (error: AppError): number | undefined => {
  if (error.code === 'RATE_LIMITED') return error.retryAfterSeconds ?? defaultPauseSeconds
  if (error.code === 'PRODUCT_UNAVAILABLE') return error.retryAfterSeconds
  return undefined
}

const pausedFor = (seconds: number, now: number): Step => ({
  state: 'paused',
  until: new Date(now + seconds * 1000).toISOString(),
})

const outcomeOf = (error: unknown, now: number): Step => {
  if (!(error instanceof AppError)) throw error
  const pause = pauseSecondsFor(error)
  if (pause === undefined) return { state: 'failed', code: error.code }
  return pausedFor(pause, now)
}

export const runSlice = async <Cursor>(
  { steps, clock }: StepDeps,
  job: StepJob<Cursor>,
): Promise<Step> => {
  const owner = randomUUID()
  const started = clock.now()
  if (!(await steps.takeLease(job.key, { owner, now: started, until: started + leaseMs }))) {
    return { state: 'busy' }
  }
  try {
    const saved = await steps.read(job.key)
    const cursor = await job.begin(saved)
    await steps.save(job.key, owner, { cursor, done: false, processed: saved?.processed ?? 0 })
    const checkpoint: Checkpoint<Cursor> = async (next) => {
      const place = { cursor: next, done: false, processed: saved?.processed ?? 0 }
      if (!(await steps.save(job.key, owner, place))) throw new AppError('CONFLICT')
    }
    const result = await job.slice(cursor, () => clock.now() - started < sliceBudgetMs, checkpoint)
    await steps.save(job.key, owner, {
      cursor: result.cursor,
      done: result.finished,
      processed: result.done,
    })
    if (result.pauseSeconds !== undefined) return pausedFor(result.pauseSeconds, clock.now())
    const progress = { done: result.done, total: result.total }
    return result.finished ? { state: 'done', ...progress } : { state: 'running', ...progress }
  } catch (error) {
    return outcomeOf(error, clock.now())
  } finally {
    await steps.release(job.key, owner)
  }
}
