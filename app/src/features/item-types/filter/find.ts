import { defineCollector } from '../collector'

export const findFilters = defineCollector<number>({
  first: 0,
  collect: async ({ jira }, leaver, startAt) => {
    const page = await jira.findFiltersOwnedBy(leaver, startAt)
    return {
      found: page.values.map(({ id, name }) => ({
        itemType: 'filter',
        refId: id,
        title: name,
        url: `/issues/?filter=${id}`,
        context: {},
      })),
      next: page.next,
    }
  },
})
