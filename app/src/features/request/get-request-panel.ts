import type { HandoverStatus } from '../../platform/db/handovers-port'
import type { LogEntry } from '../../platform/db/action-log-port'
import type { Caller } from '../../shared/pipeline'
import type { HandoverPorts } from '../handover/handover-ports'
import { mayWorkOn } from '../handover/may-work-on'
import { countStates, type StateCounts } from '../handover/item-state'
import { labelPeople, type PeopleLabels } from '../handover/people-labels'
import type { RequestRef } from './request-ref'

export type NoteState = 'added' | 'not_agent' | 'not_added'

export type PanelHandover = {
  id: string
  number: number
  status: HandoverStatus
  leaverAccountId: string
  preparedBy: string
  mayOpen: boolean
  people: PeopleLabels
  items: number
  withSuccessor: number
  states: StateCounts
  pageUrl: string | null
  note: NoteState | null
}

export type RequestPanel = { requestKey: string; handover: PanelHandover | null }

const noteState = (logged: LogEntry | undefined): NoteState | null => {
  if (logged === undefined) return null
  if (logged.result === 'ok') return 'added'
  return logged.result === 'not_allowed' && logged.detail === null ? 'not_agent' : 'not_added'
}

export const getRequestPanel = async (
  ports: Pick<HandoverPorts, 'jira' | 'jsm' | 'handovers' | 'items' | 'actionLog'>,
  caller: Caller,
  { requestKey }: RequestRef,
): Promise<RequestPanel> => {
  const request = await ports.jsm.readRequest(requestKey)
  const handover = await ports.handovers.latestForRequest(request.issueKey)
  if (!handover) return { requestKey: request.issueKey, handover: null }
  const mayOpen = mayWorkOn(caller, handover)
  // Someone who may not open the plan learns only its stage and who prepares it.
  const [tally, page, noted, people] = await Promise.all([
    mayOpen ? ports.items.tally(handover.id, caller.role) : [],
    mayOpen ? ports.handovers.pageOf(handover.id) : undefined,
    mayOpen ? ports.actionLog.latest(handover.id, 'request_note') : undefined,
    labelPeople(ports.jira, [handover.leaverAccountId, handover.preparedBy]),
  ])
  return {
    requestKey: request.issueKey,
    handover: {
      id: handover.id,
      number: handover.number,
      status: handover.status,
      leaverAccountId: handover.leaverAccountId,
      preparedBy: handover.preparedBy,
      mayOpen,
      people,
      items: tally.reduce((sum, { count }) => sum + count, 0),
      withSuccessor: tally.reduce(
        (sum, { included, chosen, count }) => sum + (included && chosen ? count : 0),
        0,
      ),
      states: countStates(tally),
      pageUrl: page?.url ?? null,
      note: noteState(noted),
    },
  }
}
