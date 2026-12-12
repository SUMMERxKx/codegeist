import type { StepKey } from '../../platform/db/step-states-port'

export type PageCursor = { version: 1; stage: 'place' | 'write' }

export const pageStepKey = (handoverId: string): StepKey => ({
  handoverId,
  phase: 'page',
  step: 'write',
})

export const freshPageCursor = (): PageCursor => ({ version: 1, stage: 'place' })

export const readPageCursor = (saved: unknown): PageCursor | undefined => {
  const cursor = saved as Partial<PageCursor> | null | undefined
  return cursor?.version === 1 && (cursor.stage === 'place' || cursor.stage === 'write')
    ? { version: 1, stage: cursor.stage }
    : undefined
}
