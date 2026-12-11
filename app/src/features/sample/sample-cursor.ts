import type { StepKey } from '../../platform/db/step-states-port'
import type { SamplePlan } from './plan-sample'

export type MakeCursor = { version: 1; job: 'make'; plan: SamplePlan }

export type RemoveCursor = {
  version: 1
  job: 'remove'
  plan: SamplePlan | null
  total: number
  kept: number
  notVisible: number
}

export type SampleCursor = MakeCursor | RemoveCursor

export const sampleStepKey: StepKey = { handoverId: '0', phase: 'sample', step: 'sample' }

export const readSampleCursor = (saved: unknown): SampleCursor | undefined => {
  const cursor = saved as Partial<SampleCursor> | null | undefined
  return cursor?.version === 1 && (cursor.job === 'make' || cursor.job === 'remove')
    ? (cursor as SampleCursor)
    : undefined
}
