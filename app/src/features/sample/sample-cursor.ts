import type { StepKey } from '../../platform/db/step-states-port'
import type { SamplePlan } from './plan-sample'

export type MakeCursor = { version: 1; job: 'make'; plan: SamplePlan }

export type RemoveCursor = {
  version: 1
  job: 'remove'
  plan: SamplePlan | null
  total: number
  since: number
  refused: number[]
  unresolved: string[]
}

export type SampleCursor = MakeCursor | RemoveCursor

export const sampleStepKey: StepKey = { handoverId: '0', phase: 'sample', step: 'sample' }

// A remove saved by version 3.0 or 3.1 has no start time and no refusals, and one saved before
// objects carried a reference has nothing unresolved.
export const readSampleCursor = (saved: unknown): SampleCursor | undefined => {
  const cursor = saved as Partial<SampleCursor> | null | undefined
  if (cursor?.version !== 1) return undefined
  if (cursor.job === 'make') return cursor as MakeCursor
  if (cursor.job !== 'remove') return undefined
  return {
    ...(cursor as RemoveCursor),
    since: cursor.since ?? 0,
    refused: cursor.refused ?? [],
    unresolved: cursor.unresolved ?? [],
  }
}
