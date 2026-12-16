import type { StepKey } from '../../platform/db/step-states-port'

export type PageStage = 'place' | 'write' | 'note'

// The sections already on the page count only for the page and the plan they were written from.
export type WrittenSections = { pageId: string; plan: string; count: number }

export type PageCursor = { version: 2; stage: PageStage; written: WrittenSections | null }

export const pageStepKey = (handoverId: string): StepKey => ({
  handoverId,
  phase: 'page',
  step: 'write',
})

export const freshPageCursor = (): PageCursor => ({ version: 2, stage: 'place', written: null })

const stages: readonly unknown[] = ['place', 'write', 'note'] satisfies PageStage[]

const isStage = (value: unknown): value is PageStage => stages.includes(value)

export const readPageCursor = (saved: unknown): PageCursor | undefined => {
  const cursor = saved as Partial<PageCursor> | null | undefined
  return cursor?.version === 2 && isStage(cursor.stage)
    ? { version: 2, stage: cursor.stage, written: cursor.written ?? null }
    : undefined
}
