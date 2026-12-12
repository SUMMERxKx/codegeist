import type { StepKey } from '../../platform/db/step-states-port'

export type PageStage = 'place' | 'write' | 'note'

export type PageCursor = { version: 1; stage: PageStage }

export const pageStepKey = (handoverId: string): StepKey => ({
  handoverId,
  phase: 'page',
  step: 'write',
})

export const freshPageCursor = (): PageCursor => ({ version: 1, stage: 'place' })

const stages: readonly unknown[] = ['place', 'write', 'note'] satisfies PageStage[]

const isStage = (value: unknown): value is PageStage => stages.includes(value)

export const readPageCursor = (saved: unknown): PageCursor | undefined => {
  const cursor = saved as Partial<PageCursor> | null | undefined
  return cursor?.version === 1 && isStage(cursor.stage)
    ? { version: 1, stage: cursor.stage }
    : undefined
}
