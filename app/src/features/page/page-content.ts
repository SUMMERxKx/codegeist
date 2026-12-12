import type { LogTally } from '../../platform/db/action-log-port'
import type { Handover } from '../../platform/db/handovers-port'
import type { StoredItem } from '../../platform/db/items-port'
import { applyProgress, type Progress } from '../apply/apply-progress'
import { countStates, type StateCounts } from '../handover/item-state'
import type { PagePorts } from './page-ports'

export const linkLimit = 100
export const checklistLimit = 300

export type SuccessorPart = { accountId: string; count: number; items: StoredItem[] }

export type PageContent = {
  handover: Handover
  states: StateCounts
  progress: Progress
  approvedBy: string | null
  successors: SuccessorPart[]
  checklist: StoredItem[]
  log: LogTally[]
  siteUrl: string | null
  writtenAt: number
}

// Forge SQL answers stop at 4 MiB, so items are read one successor at a time, each up to a limit.
const successorParts = async (ports: PagePorts, handoverId: string) => {
  const parts: SuccessorPart[] = []
  for (const { accountId, count } of await ports.items.successors(handoverId, 'admin')) {
    parts.push({
      accountId,
      count,
      items: await ports.items.forSuccessor(handoverId, accountId, linkLimit),
    })
  }
  return parts
}

export const pageContent = async (
  ports: PagePorts,
  handover: Handover,
  siteUrl: string | null,
): Promise<PageContent> => {
  const tally = await ports.items.tally(handover.id, 'admin')
  const approval = await ports.actionLog.latest(handover.id, 'approve')
  return {
    handover,
    states: countStates(tally),
    progress: applyProgress(tally),
    approvedBy: approval?.actor ?? null,
    successors: await successorParts(ports, handover.id),
    checklist: await ports.items.checklist(handover.id, checklistLimit),
    log: await ports.actionLog.tally(handover.id),
    siteUrl,
    writtenAt: ports.clock.now(),
  }
}
