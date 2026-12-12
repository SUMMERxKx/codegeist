import { defineCollector } from '../collector'

export const findProjectLeads = defineCollector<number>({
  first: 0,
  collect: async ({ jira }, { leaver }, startAt) => {
    const page = await jira.listProjects(startAt)
    return {
      found: page.values
        .filter((project) => project.leadAccountId === leaver)
        .map(({ id, key, name }) => ({
          itemType: 'project_lead',
          refId: id,
          title: `${name} (${key})`,
          url: `/browse/${key}`,
          context: { projectKey: key },
        })),
      next: page.next,
    }
  },
})
