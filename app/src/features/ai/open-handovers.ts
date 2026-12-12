import type { HandoverStatus } from '../../platform/db/handovers-port'
import type { Caller } from '../../shared/pipeline'
import type { HandoverPorts } from '../handover/handover-ports'
import { listHandovers } from '../handover/list-handovers'
import { labelPeople } from '../handover/people-labels'
import { fromPeople } from './from-people'

export type AiHandover = {
  handoverId: string
  number: number
  leaver: string
  status: HandoverStatus
  items: number
  preparedBy: string
}

export type OpenHandovers = { notice: string; handovers: AiHandover[] }

const isOpen = (status: HandoverStatus) => status !== 'done' && status !== 'cancelled'

export const openHandovers = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers'>,
  caller: Caller,
): Promise<OpenHandovers> => {
  const listed = await listHandovers(ports, caller)
  const handovers = listed.handovers.filter(({ status }) => isOpen(status))
  const { people } = listed
  const leavers = await labelPeople(
    ports.jira,
    handovers.map(({ leaverAccountId }) => leaverAccountId),
  )
  return {
    notice: fromPeople,
    handovers: handovers.map((handover) => ({
      handoverId: handover.id,
      number: handover.number,
      leaver: handover.leaverName ?? leavers[handover.leaverAccountId]?.name ?? '',
      status: handover.status,
      items: handover.items,
      preparedBy: people[handover.preparedBy]?.name ?? '',
    })),
  }
}
