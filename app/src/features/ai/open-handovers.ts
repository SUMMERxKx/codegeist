import { recentLimit } from '../../platform/db/handovers'
import type { HandoverStatus } from '../../platform/db/handovers-port'
import type { Caller } from '../../shared/pipeline'
import type { HandoverPorts } from '../handover/handover-ports'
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
export type OpenHandovers = {
  notice: string
  aiMayChange: boolean
  handovers: AiHandover[]
  more: boolean
}

const moreOpenWords = `There are more open handovers than fit here. These are the ${recentLimit} changed most recently.`

export const openHandovers = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers' | 'settings'>,
  caller: Caller,
): Promise<OpenHandovers> => {
  const [listed, { allowed }] = await Promise.all([
    ports.handovers.listOpen(caller.role === 'admin' ? null : caller.accountId),
    readAiWrites(ports.settings),
  ])
  const { handovers } = listed
  const people = await labelPeople(
    ports.jira,
    handovers.map(({ preparedBy }) => preparedBy),
  )
  const leavers = await labelPeople(
    ports.jira,
    handovers.map(({ leaverAccountId }) => leaverAccountId),
  )
  return {
    notice: listed.more ? `${fromPeople} ${moreOpenWords}` : fromPeople,
    aiMayChange: allowed,
    handovers: handovers.map((handover) => ({
      handover: aiLabel(handover.number),
      leaver: handover.leaverName ?? leavers[handover.leaverAccountId]?.name ?? '',
      status: handover.status,
      items: handover.items,
      preparedBy: people[handover.preparedBy]?.name ?? '',
    })),
    more: listed.more,
  }
}
