import type { LedObject } from '../../platform/atlassian/jira/jira-port'
import type { Paged } from '../../platform/atlassian/paged'
import { defineCollector, type CollectorPorts, type Found } from './collector'

type ProjectRef = { key: string; name: string }

export type PerProjectPage =
  { listing: number } | { queue: ProjectRef[]; projectsAt: number | null; startAt: number }

type PerProject = {
  list: (
    ports: CollectorPorts,
    projectKey: string,
    startAt: number,
  ) => Promise<Paged<LedObject, number>>
  found: (led: LedObject, project: ProjectRef) => Found
}

const after = (queue: ProjectRef[], projectsAt: number | null): PerProjectPage | null => {
  if (queue.length > 0) return { queue, projectsAt, startAt: 0 }
  return projectsAt === null ? null : { listing: projectsAt }
}

export const perProject = ({ list, found }: PerProject) =>
  defineCollector<PerProjectPage>({
    first: { listing: 0 },
    collect: async (ports, { leaver }, page) => {
      if ('listing' in page) {
        const projects = await ports.jira.listProjects(page.listing)
        const queue = projects.values.map(({ key, name }) => ({ key, name }))
        return { found: [], next: after(queue, projects.next) }
      }
      const [project, ...rest] = page.queue as [ProjectRef, ...ProjectRef[]]
      const led = await list(ports, project.key, page.startAt)
      return {
        found: led.values
          .filter(({ leadAccountId }) => leadAccountId === leaver)
          .map((object) => found(object, project)),
        next: led.next === null ? after(rest, page.projectsAt) : { ...page, startAt: led.next },
      }
    },
  })
