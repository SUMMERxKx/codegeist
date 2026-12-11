import type { ItemCount, ItemRow, ItemsPort, StoredItem } from '../../src/platform/db/items-port'
import { failureQueue, type FailureQueue } from './failures'

export type FakeItemRow = StoredItem & { handoverId: string; foundAs: string }

export type FakeItems = ItemsPort &
  FailureQueue<keyof ItemsPort> & { state: { rows: FakeItemRow[] } }

const fitted = (item: ItemRow): ItemRow => ({
  ...structuredClone(item),
  title: item.title.slice(0, 512),
  url: item.url?.slice(0, 1024) ?? null,
})

const asItem = ({
  id,
  itemType,
  product,
  mode,
  refId,
  title,
  url,
  context,
}: FakeItemRow): StoredItem => ({
  id,
  itemType,
  product,
  mode,
  refId,
  title,
  url,
  context: structuredClone(context),
})

const byPlace = (a: StoredItem, b: StoredItem) =>
  a.itemType.localeCompare(b.itemType) || Number(BigInt(a.id) - BigInt(b.id))

export const fakeItems = (): FakeItems => {
  const state = { rows: [] as FakeItemRow[] }
  const failures = failureQueue<keyof ItemsPort>()
  let nextId = 0
  return {
    state,
    failNext: failures.failNext,
    save: (handoverId, foundAs, items) =>
      failures.answer('save', () => {
        for (const item of items.map(fitted)) {
          const same = state.rows.find(
            (row) =>
              row.handoverId === handoverId &&
              row.itemType === item.itemType &&
              row.refId === item.refId,
          )
          if (same) Object.assign(same, { title: item.title, url: item.url, context: item.context })
          else {
            nextId += 1
            state.rows.push({ ...item, id: String(nextId), handoverId, foundAs })
          }
        }
      }),
    count: (handoverId) =>
      failures.answer('count', () => {
        const counts = new Map<string, ItemCount>()
        for (const { product, itemType, mode } of state.rows.filter(
          (row) => row.handoverId === handoverId,
        )) {
          const key = [product, itemType, mode].join(' ')
          const known = counts.get(key) ?? { product, itemType, mode, count: 0 }
          known.count += 1
          counts.set(key, known)
        }
        return [...counts.keys()].sort().map((key) => counts.get(key) as ItemCount)
      }),
    list: (handoverId, product, after) =>
      failures.answer('list', () =>
        state.rows
          .filter((row) => row.handoverId === handoverId && row.product === product)
          .sort(byPlace)
          .filter(
            (row) =>
              !after ||
              row.itemType > after.itemType ||
              (row.itemType === after.itemType && BigInt(row.id) > BigInt(after.id)),
          )
          .slice(0, 100)
          .map(asItem),
      ),
  }
}
