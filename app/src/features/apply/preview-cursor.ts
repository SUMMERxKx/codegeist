import type { ItemPlace, Product } from '../../platform/db/items-port'
import type { StepKey } from '../../platform/db/step-states-port'
import { freshScanCursor, type ScanRun } from '../scan/scan-cursor'

export type PreviewStage = 'find' | 'check' | 'done'

export type PreviewCursor = {
  version: 1
  by: string
  stage: PreviewStage
  runs: ScanRun[]
  appeared: number
  product: Product
  after: ItemPlace | null
  checked: number
}

export const previewStepKey = (handoverId: string): StepKey => ({
  handoverId,
  phase: 'approve',
  step: 'preview',
})

export const freshPreviewCursor = (by: string): PreviewCursor => ({
  version: 1,
  by,
  stage: 'find',
  runs: freshScanCursor().runs,
  appeared: 0,
  product: 'jira',
  after: null,
  checked: 0,
})

export const readPreviewCursor = (saved: unknown): PreviewCursor | undefined => {
  const cursor = saved as Partial<PreviewCursor> | null | undefined
  return cursor?.version === 1 && typeof cursor.by === 'string' && Array.isArray(cursor.runs)
    ? (cursor as PreviewCursor)
    : undefined
}
