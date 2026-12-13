import type { HandoverStatus } from '../../platform/db/handovers-port'
import type { Caller } from '../../shared/pipeline'
import type { HandoverPorts } from '../handover/handover-ports'
import { listHandovers } from '../handover/list-handovers'
import { labelPeople } from '../handover/people-labels'
import { readAiWrites } from '../settings/ai-writes'
import { aiLabel } from './ai-handover'
import { fromPeople } from './from-people'

export type AiHandover = {
  handover: string
  leaver: string
  status: HandoverStatus
  items: number
  preparedBy: string
}

// aiMayChange lets the agent say a change is not allowed before Rovo asks the person to confirm
// one: a GET action runs without a confirmation card.
export type OpenHandovers = { notice: string; aiMayChange: boolean; handovers: AiHandover[] }

const isOpen = (status: HandoverStatus) => status !== 'done' && status !== 'cancelled'

export const openHandovers = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers' | 'settings'>,
  caller: Caller,
): Promise<OpenHandovers> => {
  const [listed, { allowed }] = await Promise.all([
    listHandovers(ports, caller),
    readAiWrites(ports.settings),
  ])
  const handovers = listed.handovers.filter(({ status }) => isOpen(status))
  const { people } = listed
  const leavers = await labelPeople(
    ports.jira,
    handovers.map(({ leaverAccountId }) => leaverAccountId),
  )
  return {
    notice: fromPeople,
    aiMayChange: allowed,
    handovers: handovers.map((handover) => ({
      handover: aiLabel(handover.number),
      leaver: handover.leaverName ?? leavers[handover.leaverAccountId]?.name ?? '',
      status: handover.status,
      items: handover.items,
      preparedBy: people[handover.preparedBy]?.name ?? '',
    })),
  }
}
