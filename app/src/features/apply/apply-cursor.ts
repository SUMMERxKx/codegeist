import type { ItemType } from '../../platform/db/items-port'
import type { StepKey } from '../../platform/db/step-states-port'

export const applyOrder: readonly ItemType[] = [
  'project_lead',
  'component_lead',
  'filter',
  'dashboard',
  'work_item',
  'page',
]

export type BulkRun = {
  taskId: string | null
  // Not in a cursor saved before bulk changes were saved ahead of asking for them.
  askedAt?: number
  successor: string
  previousOwner: string
  items: { id: string; refId: string }[]
}

export type ApplyCursor = { version: 1; kind: number; bulk: BulkRun | null }

export const applyStepKey = (handoverId: string): StepKey => ({
  handoverId,
  phase: 'apply',
  step: 'apply',
})

export const freshApplyCursor = (): ApplyCursor => ({ version: 1, kind: 0, bulk: null })

export const readApplyCursor = (saved: unknown): ApplyCursor | undefined => {
  const cursor = saved as Partial<ApplyCursor> | null | undefined
  return cursor?.version === 1 && typeof cursor.kind === 'number'
    ? (cursor as ApplyCursor)
    : undefined
}
