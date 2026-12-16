import type { ItemsPort, ItemPlace, ItemType, StoredItem } from '../../platform/db/items-port'
import type { SampleObjectType, SampleRecordsPort } from '../../platform/db/sample-records-port'
import type { Role } from '../../shared/role'
import { products } from '../item-types/item-kinds'

const objectTypes: Partial<Record<ItemType, SampleObjectType[]>> = {
  component_lead: ['component'],
  work_item: ['work_item', 'request'],
  approval: ['work_item', 'request'],
  request: ['work_item', 'request'],
  filter: ['filter'],
  dashboard: ['dashboard'],
  page: ['page'],
}

export const samplePlan = async (
  ports: { items: ItemsPort; sampleRecords: SampleRecordsPort },
  handoverId: string,
  seenBy: Role,
): Promise<{ items: StoredItem[]; sampleIds: Set<string> }> => {
  const items: StoredItem[] = []
  const sampleIds = new Set<string>()
  for (const product of products) {
    let after: ItemPlace | null = null
    for (;;) {
      const page = await ports.items.list(handoverId, product, after, seenBy)
      const refs = await ports.sampleRecords.known(
        page.flatMap(({ itemType, refId }) =>
          (objectTypes[itemType] ?? []).map((objectType) => ({ objectType, refId })),
        ),
      )
      const recorded = new Set(refs.map(({ objectType, refId }) => `${objectType}/${refId}`))
      for (const item of page) {
        if (
          (objectTypes[item.itemType] ?? []).some((type) => recorded.has(`${type}/${item.refId}`))
        ) {
          sampleIds.add(item.id)
        }
      }
      items.push(...page)
      const last = page.at(-1)
      if (!last) break
      after = { itemType: last.itemType, id: last.id }
    }
  }
  return { items, sampleIds }
}
