import { defineCollector } from '../collector'

type Page = { checked: boolean; startAt: number }

export const findBlockedProjects = defineCollector<Page>({
  first: { checked: false, startAt: 0 },
  collect: async ({ jira }, _search, page) => {
    if (!page.checked) {
      const blocked = await jira.anyContentBlocked()
      return { found: [], next: blocked ? { checked: true, startAt: 0 } : null }
    }
    const projects = await jira.listProjects(page.startAt)
    const blocking = new Set(await jira.projectsBlockingApps(projects.values.map(({ id }) => id)))
    return {
      found: projects.values
        .filter(({ id }) => blocking.has(id))
        .map(({ id, key, name }) => ({
          itemType: 'blocked_project',
          refId: id,
          title: `${name} (${key})`,
          url: `/browse/${key}`,
          context: { projectKey: key },
        })),
      next: projects.next === null ? null : { checked: true, startAt: projects.next },
    }
  },
})
