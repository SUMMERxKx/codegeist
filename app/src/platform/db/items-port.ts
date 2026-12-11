export type Product = 'jira' | 'confluence' | 'jsm'

export type ItemMode = 'auto' | 'manual'

export type ItemType =
  | 'work_item'
  | 'project_lead'
  | 'component_lead'
  | 'release_driver'
  | 'filter'
  | 'dashboard'
  | 'page'
  | 'blogpost'
  | 'whiteboard'
  | 'database'
  | 'folder'
  | 'smart_link'
  | 'space_owner'
  | 'approval'
  | 'request'
  | 'blocked_project'
  | 'blocked_space'

export type FoundAs = 'admin'

export type ItemContext = Record<string, string | number | null>

export type ItemRow = {
  itemType: ItemType
  product: Product
  mode: ItemMode
  refId: string
  title: string
  url: string | null
  context: ItemContext
}

export type StoredItem = ItemRow & { id: string }

export type ItemCount = { product: Product; itemType: ItemType; mode: ItemMode; count: number }

export type ItemPlace = { itemType: ItemType; id: string }

export type ItemsPort = {
  save: (handoverId: string, foundAs: FoundAs, items: ItemRow[]) => Promise<void>
  count: (handoverId: string) => Promise<ItemCount[]>
  list: (handoverId: string, product: Product, after: ItemPlace | null) => Promise<StoredItem[]>
}
