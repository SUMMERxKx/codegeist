import type { StepKey } from '../../platform/db/step-states-port'
import type { SkipReason } from '../item-types/collector'
import { collectorNames, collectors, type CollectorName } from './collectors'

export type ScanRun = {
  collector: CollectorName
  state: 'waiting' | 'done' | 'skipped'
  page: unknown
  skippedFor: SkipReason | null
}

export type ScanCursor = { version: 1; runs: ScanRun[] }

export const scanStepKey = (handoverId: string): StepKey => ({
  handoverId,
  phase: 'scan',
  step: 'scan',
})

export const freshScanCursor = (): ScanCursor => ({
  version: 1,
  runs: collectorNames.map((collector) => ({
    collector,
    state: 'waiting',
    page: collectors[collector].first,
    skippedFor: null,
  })),
})

export const readScanCursor = (saved: unknown): ScanCursor | undefined => {
  const cursor = saved as Partial<ScanCursor> | null | undefined
  return cursor?.version === 1 && Array.isArray(cursor.runs) ? (cursor as ScanCursor) : undefined
}
