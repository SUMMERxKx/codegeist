import { defineCollector } from '../collector'

export const findDashboards = defineCollector<number>({
  first: 0,
  collect: async ({ jira }, { leaver }, startAt) => {
    const page = await jira.findDashboardsOwnedBy(leaver, startAt)
    return {
      found: page.values.map(({ id, name }) => ({
        itemType: 'dashboard',
        refId: id,
        title: name,
        url: `/jira/dashboards/${id}`,
        context: {},
      })),
      next: page.next,
    }
  },
})
