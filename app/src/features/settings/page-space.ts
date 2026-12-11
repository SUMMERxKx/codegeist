import type { ConfluenceSpace } from '../../platform/atlassian/confluence/confluence-port'
import type { SettingsPort } from '../../platform/db/settings-port'

export type PageSpace = ConfluenceSpace

const isPageSpace = (value: unknown): value is PageSpace => {
  if (typeof value !== 'object' || value === null) return false
  const { id, key, name } = value as Partial<Record<keyof PageSpace, unknown>>
  return typeof id === 'string' && typeof key === 'string' && typeof name === 'string'
}

export const readPageSpace = async (settings: SettingsPort): Promise<PageSpace | null> => {
  const value = await settings.read('setting:page-space')
  return isPageSpace(value) ? { id: value.id, key: value.key, name: value.name } : null
}
