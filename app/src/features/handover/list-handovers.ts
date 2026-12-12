import type { Handover, HandoverListing, HandoverStatus } from '../../platform/db/handovers-port'
import type { Caller } from '../../shared/pipeline'
import type { HandoverPorts } from './handover-ports'
import { labelPeople, type PeopleLabels } from './people-labels'

export type { Handover, HandoverListing, HandoverStatus }

export type HandoversAnswer = { handovers: HandoverListing[]; people: PeopleLabels }

export const listHandovers = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers'>,
  caller: Caller,
): Promise<HandoversAnswer> => {
  const handovers = await ports.handovers.listRecent(
    caller.role === 'admin' ? null : caller.accountId,
  )
  return {
    handovers,
    people: await labelPeople(
      ports.jira,
      handovers.map(({ preparedBy }) => preparedBy),
    ),
  }
}
