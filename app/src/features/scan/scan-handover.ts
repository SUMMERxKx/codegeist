import type { Handover } from '../../platform/db/handovers-port'
import { runSlice, type StepJob } from '../../platform/steps/run-slice'
import { AppError } from '../../shared/errors'
import type { Step } from '../../shared/step'
import type { HandoverRef } from '../handover/handover-ref'
import { advanceRun, isWaiting } from './advance-run'
import {
  freshScanCursor,
  readScanCursor,
  scanStepKey,
  type ScanCursor,
  type ScanRun,
} from './scan-cursor'
import type { ScanPorts } from './scan-ports'

const advance = async (ports: ScanPorts, handover: Handover, run: ScanRun): Promise<ScanRun> => {
  const advanced = await advanceRun(ports, handover.leaverAccountId, run)
  await ports.items.save(handover.id, 'admin', advanced.found)
  return advanced.run
}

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
    if (finished) await ports.handovers.move(handover.id, 'scanning', 'preparing')
    return { cursor: { ...cursor, runs }, done, total: runs.length, finished }
  },
})

export const scanHandover = async (
  ports: ScanPorts,
  { handoverId }: HandoverRef,
): Promise<Step> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  if (handover.status === 'cancelled') throw new AppError('INVALID_INPUT')
  return runSlice(ports, scanJob(ports, handover))
}
