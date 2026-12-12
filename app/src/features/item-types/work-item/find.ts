import { defineCollector } from '../collector'
import { workItemFound } from '../work-item-found'

export const findWorkItems = defineCollector<string | null>({
  first: null,
  collect: async ({ jira }, { leaver }, pageToken) => {
    const page = await jira.findOpenWorkItemsAssignedTo(leaver, pageToken)
    return { found: page.values.map(workItemFound('work_item')), next: page.next }
  },
})
