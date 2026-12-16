import type { ItemType } from './items-port'
import type { SampleObjectType } from './sample-records-port'

// Jira work items, requests and approvals share Jira's issue ids.
export const sampleItemKinds: readonly [SampleObjectType, ItemType][] = [
  ['component', 'component_lead'],
  ['work_item', 'work_item'],
  ['work_item', 'request'],
  ['work_item', 'approval'],
  ['request', 'work_item'],
  ['request', 'request'],
  ['request', 'approval'],
  ['filter', 'filter'],
  ['dashboard', 'dashboard'],
  ['page', 'page'],
]
