import type { ItemType } from '../item-types/item-kinds'

export const takesSuccessor: Record<ItemType, boolean> = {
  work_item: true,
  project_lead: true,
  component_lead: true,
  release_driver: true,
  filter: true,
  dashboard: true,
  page: true,
  blogpost: true,
  whiteboard: true,
  database: true,
  folder: true,
  smart_link: true,
  space_owner: true,
  approval: false,
  request: false,
  blocked_project: false,
  blocked_space: false,
}
