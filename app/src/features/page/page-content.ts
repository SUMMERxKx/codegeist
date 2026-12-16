import type { LogTally } from '../../platform/db/action-log-port'
import type { Handover } from '../../platform/db/handovers-port'
import type { StoredItem, SuccessorCount } from '../../platform/db/items-port'
import { applyProgress, type Progress } from '../apply/apply-progress'
import { countStates, type StateCounts } from '../handover/item-state'
import type { PagePorts } from './page-ports'
import { successorParts, type SuccessorPart } from './successor-parts'

export const checklistLimit = 300

export type PageContent = {
  handover: Handover
  states: StateCounts
  progress: Progress
  approvedBy: string | null
  successors: SuccessorPart[]
  successorTotal: number
  checklist: StoredItem[]
  log: LogTally[]
  siteUrl: string | null
  writtenAt: number
}

export type FirstSuccessors = { first: SuccessorCount[]; total: number }

export const pageContent = async (
  ports: PagePorts,
  handover: Handover,
  siteUrl: string | null,
  { first, total }: FirstSuccessors,
): Promise<PageContent> => {
  const tally = await ports.items.tally(handover.id, 'admin')
  const approval = await ports.actionLog.latest(handover.id, 'approve')
  return {
    handover,
    states: countStates(tally),
    progress: applyProgress(tally),
    approvedBy: approval?.actor ?? null,
    successors: await successorParts(ports.items, handover.id, first),
    successorTotal: total,
    checklist: await ports.items.checklist(handover.id, checklistLimit),
    log: await ports.actionLog.tally(handover.id),
    siteUrl,
    writtenAt: ports.clock.now(),
  }
}
