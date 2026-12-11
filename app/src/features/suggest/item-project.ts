import type { StoredItem } from '../../platform/db/items-port'

const keyPrefix = (key: string) => /^([A-Z][A-Z0-9_]*)-\d+$/.exec(key)?.[1] ?? null

export const itemProject = ({ itemType, context }: StoredItem): string | null => {
  const projectKey = context['projectKey']
  const key = context['key']
  switch (itemType) {
    case 'project_lead':
    case 'component_lead':
    case 'release_driver':
      return typeof projectKey === 'string' ? projectKey : null
    case 'work_item':
      return typeof key === 'string' ? keyPrefix(key) : null
    default:
      return null
  }
}
