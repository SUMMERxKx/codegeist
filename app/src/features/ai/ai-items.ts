import type { ItemType } from '../../platform/db/items-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import type { HandoverPorts } from '../handover/handover-ports'
import { readHandoverRef } from '../handover/handover-ref'
import type { ItemState } from '../handover/item-state'
import { listItems, readItemsPage, type ItemsPage } from '../handover/list-items'
import { labelPeople } from '../handover/people-labels'
import { readOptionalText } from './ai-input'
import { fromPeople } from './from-people'
import { labelled, labelledOrNone, type PersonOut } from './person-out'

export type AiItem = {
  itemId: string
  kind: ItemType
  title: string
  url: string | null
  state: ItemState
  included: boolean
  byHand: boolean
  takesSuccessor: boolean
  successor: PersonOut | null
  suggestions: PersonOut[]
  note: string | null
}

export type AiItems = { notice: string; items: AiItem[]; next: string | null }

export const readAiItemsPage = (payload: unknown): ItemsPage => {
  const product = readOptionalText(payload, 'product', 16) ?? 'jira'
  const after = readOptionalText(payload, 'after', 64)
  const [afterType, afterId, ...rest] = after === null ? [] : after.split(':')
  if (rest.length > 0) throw new AppError('INVALID_INPUT')
  return readItemsPage({ ...readHandoverRef(payload), product, afterType, afterId })
}

export const aiItems = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers' | 'items' | 'suggestions'>,
  caller: Caller,
  page: ItemsPage,
): Promise<AiItems> => {
  const answer = await listItems(ports, caller, page)
  const suggested = await labelPeople(
    ports.jira,
    answer.items.flatMap(({ suggestions }) => suggestions.map(({ accountId }) => accountId)),
  )
  const people = { ...answer.people, ...suggested }
  return {
    notice: fromPeople,
    items: answer.items.map((item) => ({
      itemId: item.id,
      kind: item.itemType,
      title: item.title,
      url: item.url,
      state: item.state,
      included: item.included,
      byHand: item.mode === 'manual',
      takesSuccessor: item.takesSuccessor,
      successor: labelledOrNone(people, item.successor),
      suggestions: item.suggestions.map(({ accountId }) => labelled(people, accountId)),
      note: item.note,
    })),
    next: answer.next === null ? null : `${answer.next.itemType}:${answer.next.id}`,
  }
}
