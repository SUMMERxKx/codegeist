import type { ItemPlace, ItemType, Product, StoredItem } from '../../platform/db/items-port'
import { itemPageSize } from '../../platform/db/items'
import type { Suggestion } from '../../platform/db/suggestions-port'
import { AppError } from '../../shared/errors'
import type { Caller } from '../../shared/pipeline'
import { itemKinds, products } from '../item-types/item-kinds'
import { takesSuccessor } from '../suggest/takes-successor'
import { handoverFor } from './handover-for'
import type { HandoverPorts } from './handover-ports'
import { readHandoverRef, type HandoverRef } from './handover-ref'
import { itemStateOf, type ItemState } from './item-state'
import { labelPeople, type PeopleLabels } from './people-labels'
import { visibleItems } from './visible-items'

export type ItemsPage = HandoverRef & { product: Product; after: ItemPlace | null }

export type PlannedItem = StoredItem & {
  takesSuccessor: boolean
  suggestions: Suggestion[]
  state: ItemState
}

export type ItemsAnswer = {
  items: PlannedItem[]
  next: ItemPlace | null
  people: PeopleLabels
  hidden: number
}

const isProduct = (value: unknown): value is Product =>
  (products as readonly unknown[]).includes(value)

const isItemType = (value: unknown): value is ItemType =>
  typeof value === 'string' && Object.hasOwn(itemKinds, value)

const readAfter = (afterType: unknown, afterId: unknown): ItemPlace | null => {
  if (afterType === undefined && afterId === undefined) return null
  if (!isItemType(afterType) || typeof afterId !== 'string' || !/^\d{1,19}$/.test(afterId)) {
    throw new AppError('INVALID_INPUT')
  }
  return { itemType: afterType, id: afterId }
}

export type PagePlace = Omit<ItemsPage, 'handoverId'>

export const readPagePlace = (payload: unknown): PagePlace => {
  const { product, afterType, afterId } = (payload ?? {}) as Record<string, unknown>
  if (!isProduct(product)) throw new AppError('INVALID_INPUT')
  return { product, after: readAfter(afterType, afterId) }
}

export const readItemsPage = (payload: unknown): ItemsPage => ({
  ...readHandoverRef(payload),
  ...readPagePlace(payload),
})

export const listItems = async (
  ports: Pick<HandoverPorts, 'jira' | 'handovers' | 'items' | 'suggestions' | 'confluence'>,
  caller: Caller,
  { handoverId, product, after }: ItemsPage,
): Promise<ItemsAnswer> => {
  await handoverFor(ports.handovers, caller, handoverId)
  const stored = await ports.items.list(handoverId, product, after, caller.role)
  const { items, hidden } = await visibleItems(ports, caller.role, stored)
  const suggested = await ports.suggestions.listFor(
    handoverId,
    items.filter(({ itemType }) => takesSuccessor[itemType]).map(({ id }) => id),
  )
  const last = stored.at(-1)
  return {
    hidden,
    items: items.map((item) => ({
      ...item,
      takesSuccessor: takesSuccessor[item.itemType],
      suggestions: suggested[item.id] ?? [],
      state: itemStateOf(item),
    })),
    next: last && stored.length === itemPageSize ? { itemType: last.itemType, id: last.id } : null,
    people: await labelPeople(
      ports.jira,
      items.map(({ successor }) => successor),
    ),
  }
}
