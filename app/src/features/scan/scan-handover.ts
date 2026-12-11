import type { Handover } from '../../platform/db/handovers-port'
import { runSlice, type StepJob } from '../../platform/steps/run-slice'
import { AppError } from '../../shared/errors'
import type { Step } from '../../shared/step'
import type { HandoverRef } from '../handover/handover-ref'
import type { Collected, SkipReason } from '../item-types/collector'
import { itemKinds } from '../item-types/item-kinds'
import { collectors } from './collectors'
import {
  freshScanCursor,
  readScanCursor,
  scanStepKey,
  type ScanCursor,
  type ScanRun,
} from './scan-cursor'
import type { ScanPorts } from './scan-ports'

// Jira and Confluence answer 404 for "cannot see" as well as for "not there", so a
// search they refuse is named as not searched, never counted as finding nothing.
const skippedErrors: readonly SkipReason[] = ['NOT_VISIBLE', 'NOT_ALLOWED', 'PRODUCT_NOT_CONNECTED']

const isSkip = (code: string): code is SkipReason =>
  (skippedErrors as readonly string[]).includes(code)

const collect = async (
  ports: ScanPorts,
  leaver: string,
  run: ScanRun,
): Promise<Collected<unknown>> => {
  try {
    return await collectors[run.collector].collect(ports, leaver, run.page)
  } catch (error) {
    if (error instanceof AppError && isSkip(error.code)) return { skipped: error.code }
    throw error
  }
}

const advance = async (ports: ScanPorts, handover: Handover, run: ScanRun): Promise<ScanRun> => {
  const collected = await collect(ports, handover.leaverAccountId, run)
  if ('skipped' in collected) return { ...run, state: 'skipped', skippedFor: collected.skipped }
  await ports.items.save(
    handover.id,
    'admin',
    collected.found.map((found) => ({ ...found, ...itemKinds[found.itemType] })),
  )
  return collected.next === null
    ? { ...run, state: 'done', page: null }
    : { ...run, page: collected.next }
}

const isWaiting = (run: ScanRun) => run.state === 'waiting'

export const scanJob = (ports: ScanPorts, handover: Handover): StepJob<ScanCursor> => ({
  key: scanStepKey(handover.id),
  begin: (saved) => Promise.resolve(readScanCursor(saved?.cursor) ?? freshScanCursor()),
  slice: async (cursor, hasTime) => {
    const runs = [...cursor.runs]
    let calls = 0
    let index = runs.findIndex(isWaiting)
    while (index >= 0 && (calls === 0 || hasTime())) {
      try {
        runs[index] = await advance(ports, handover, runs[index] as ScanRun)
      } catch (error) {
        if (calls === 0 || !(error instanceof AppError)) throw error
        break
      }
      calls += 1
      index = runs.findIndex(isWaiting)
    }
    const done = runs.filter((run) => !isWaiting(run)).length
    const finished = done === runs.length
    if (finished) await ports.handovers.markScanned(handover.id)
    return { cursor: { ...cursor, runs }, done, total: runs.length, finished }
  },
})

export const scanHandover = async (
  ports: ScanPorts,
  { handoverId }: HandoverRef,
): Promise<Step> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  return runSlice(ports, scanJob(ports, handover))
}
