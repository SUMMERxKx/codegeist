import type { Handover } from '../../platform/db/handovers-port'
import { runSlice, type StepJob } from '../../platform/steps/run-slice'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { Step } from '../../shared/step'
import type { HandoverRef } from '../handover/handover-ref'
import { addPageNote } from '../request/add-page-note'
import { freshPageCursor, pageStepKey, readPageCursor, type PageCursor } from './page-cursor'
import type { PagePorts } from './page-ports'
import { placePage } from './place-page'
import { writeSections } from './write-sections'

export const pageJob = (
  ports: PagePorts,
  handover: Handover,
  caller: Caller,
): StepJob<PageCursor> => ({
  key: pageStepKey(handover.id),
  begin: (saved) =>
    Promise.resolve(
      (saved?.done === true ? undefined : readPageCursor(saved?.cursor)) ?? freshPageCursor(),
    ),
  slice: async (saved, hasTime) => {
    const page = await placePage(ports, handover, caller)
    const noting = handover.requestKey !== null
    let cursor = saved
    const at = (stage: PageCursor['stage'], done: number, later: number, finished = false) => ({
      cursor: { ...cursor, stage },
      done,
      total: later + (noting ? 3 : 2),
      finished,
    })
    if (cursor.stage === 'place' && !hasTime()) return at('write', 1, 0)
    if (cursor.stage !== 'note') {
      const { written, later, finished } = await writeSections(
        ports,
        handover,
        page,
        cursor.written,
        hasTime,
      )
      cursor = { ...cursor, written }
      if (!finished) return at('write', 1 + written.count, later)
      if (!noting) return at('write', 2 + later, later, true)
      if (!hasTime()) return at('note', 2 + later, later)
    }
    const later = cursor.written?.count ?? 0
    const link = await ports.handovers.pageOf(handover.id)
    await addPageNote(ports, handover, caller, link?.url ?? null)
    return at('note', 3 + later, later, true)
  },
})

export const writeHandoverPage = async (
  ports: PagePorts,
  caller: Caller,
  { handoverId }: HandoverRef,
): Promise<Step> => {
  const handover = await ports.handovers.get(handoverId)
  if (!handover) throw new AppError('NOT_VISIBLE')
  if (handover.status === 'scanning' || handover.status === 'cancelled') {
    throw new AppError('INVALID_INPUT')
  }
  return runSlice(ports, pageJob(ports, handover, caller))
}
