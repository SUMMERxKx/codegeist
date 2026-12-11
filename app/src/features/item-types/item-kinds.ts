import type { ItemMode, ItemType, Product } from '../../platform/db/items-port'

export type { ItemMode, ItemType, Product }

export type ItemKind = { product: Product; mode: ItemMode }

export const products: readonly Product[] = ['jira', 'confluence', 'jsm']

const jira = (mode: ItemMode): ItemKind => ({ product: 'jira', mode })
const confluence = (mode: ItemMode): ItemKind => ({ product: 'confluence', mode })

export const itemKinds: Record<ItemType, ItemKind> = {
  work_item: jira('auto'),
  project_lead: jira('auto'),
  component_lead: jira('auto'),
  release_driver: jira('manual'),
  filter: jira('auto'),
  dashboard: jira('auto'),
  blocked_project: jira('manual'),
  page: confluence('auto'),
  blogpost: confluence('manual'),
  whiteboard: confluence('manual'),
  database: confluence('manual'),
  folder: confluence('manual'),
  smart_link: confluence('manual'),
  space_owner: confluence('manual'),
  blocked_space: confluence('manual'),
  approval: { product: 'jsm', mode: 'manual' },
  request: { product: 'jsm', mode: 'manual' },
}
