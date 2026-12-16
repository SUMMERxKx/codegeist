import type { ItemType } from '../../platform/db/items-port'
import type { Person } from '../../shared/pipeline'
import type { HandoverPorts } from '../handover/handover-ports'
import { labelPeople } from '../handover/people-labels'
import { visibleItems } from '../handover/visible-items'
import { aiLabel } from './ai-handover'
import { fromPeople } from './from-people'

export type InheritedOut = {
  kind: ItemType
  title: string
  url: string | null
  from: string
  handover: string | null
}

export type InheritedAnswer = {
  notice: string
  items: InheritedOut[]
  more: boolean
  hidden: number
}

export const inheritedLimit = 50

export const whatIInherited = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers' | 'items' | 'confluence'>,
  { accountId }: Person,
): Promise<InheritedAnswer> => {
  const stored = await ports.items.inheritedBy(accountId, inheritedLimit)
  const { items, hidden } = await visibleItems(ports, 'anyone', stored)
  const handoverIds = [...new Set(items.map(({ handoverId }) => handoverId))]
  const handovers = new Map(
    (await Promise.all(handoverIds.map((id) => ports.handovers.get(id)))).flatMap((handover) =>
      handover ? [[handover.id, handover] as const] : [],
    ),
  )
  const leavers = await labelPeople(
    ports.jira,
    [...handovers.values()].map(({ leaverAccountId }) => leaverAccountId),
  )
  return {
    hidden,
    notice: fromPeople,
    items: items.map((item) => {
      const handover = handovers.get(item.handoverId)
      return {
        kind: item.itemType,
        title: item.title,
        url: item.url,
        from:
          handover === undefined
            ? ''
            : (handover.leaverName ?? leavers[handover.leaverAccountId]?.name ?? ''),
        handover: handover === undefined ? null : aiLabel(handover.number),
      }
    }),
    more: stored.length === inheritedLimit,
  }
}
