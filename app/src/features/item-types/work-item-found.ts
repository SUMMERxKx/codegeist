import type { WorkItem } from '../../platform/atlassian/jira/jira-port'
import type { ItemType } from '../../platform/db/items-port'
import type { Found } from './collector'

export const workItemFound =
  (itemType: Extract<ItemType, 'work_item' | 'approval' | 'request'>) =>
  ({ id, key, summary }: WorkItem): Found => ({
    itemType,
    refId: id,
    title: `${key} ${summary}`,
    url: `/browse/${key}`,
    context: { key },
  })
