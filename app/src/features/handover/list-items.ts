import type { ItemPlace, ItemType, Product, StoredItem } from '../../platform/db/items-port'
import { itemPageSize } from '../../platform/db/items'
import { AppError } from '../../shared/errors'
import { itemKinds } from '../item-types/item-kinds'
import { products } from './get-plan'
import type { HandoverPorts } from './handover-ports'
import { readHandoverRef, type HandoverRef } from './handover-ref'

export type ItemsPage = HandoverRef & { product: Product; after: ItemPlace | null }

export type ItemsAnswer = { items: StoredItem[]; next: ItemPlace | null }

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

export const readItemsPage = (payload: unknown): ItemsPage => {
  const { product, afterType, afterId } = (payload ?? {}) as Record<string, unknown>
  if (!isProduct(product)) throw new AppError('INVALID_INPUT')
  return { ...readHandoverRef(payload), product, after: readAfter(afterType, afterId) }
}

export const listItems = async (
  ports: Pick<HandoverPorts, 'items'>,
  { handoverId, product, after }: ItemsPage,
): Promise<ItemsAnswer> => {
  const items = await ports.items.list(handoverId, product, after)
  const last = items.at(-1)
  return {
    items,
    next: last && items.length === itemPageSize ? { itemType: last.itemType, id: last.id } : null,
  }
}
