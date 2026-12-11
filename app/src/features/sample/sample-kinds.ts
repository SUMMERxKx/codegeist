import type { Myself, NamedObject } from '../../platform/atlassian/jira/jira-port'
import type { SampleObjectType } from '../../platform/db/sample-records-port'
import type { PageSpace } from '../settings/page-space'
import type { SampleDesk, SamplePlan, SampleProject } from './plan-sample'
import { requestPrefix, sampleLabel, sampleObjects, type SampleObject } from './sample-objects'
import type { SamplePorts } from './sample-ports'

type Parents = { project: SampleProject; space: PageSpace; desk: SampleDesk }

type Prerequisite = keyof Parents

type Made<P extends Prerequisite> = { ports: SamplePorts; me: Myself; parent: Parents[P] }

type Kind<P extends Prerequisite> = {
  needs: P
  parentRef: (parent: Parents[P]) => string
  create: (made: Made<P>, name: string) => Promise<string>
  candidates: (made: Made<P>, name: string) => Promise<NamedObject[]>
  remove: ((ports: SamplePorts, refId: string) => Promise<void>) | 'kept'
}

type AnyKind = { [P in Prerequisite]: Kind<P> }[Prerequisite]

export type BoundKind = {
  parentRef: string
  create: (object: SampleObject) => Promise<string>
  find: (object: SampleObject, taken: ReadonlySet<string>) => Promise<string | undefined>
}

export type SampleContext = { ports: SamplePorts; plan: SamplePlan }

const description = 'Made by Handover for Try it on yourself. Remove sample data deletes it.'

const pageBody =
  '<p>Made by Handover for Try it on yourself, owned by you so a handover can move it.</p>' +
  '<p>Remove sample data leaves this page in place. Delete it when you no longer need it.</p>'

const summariesAsNames = (items: { id: string; summary: string }[]): NamedObject[] =>
  items.map(({ id, summary }) => ({ id, name: summary }))

const nameOf = (object: SampleObject, me: Myself) =>
  object.type === 'request' ? `${requestPrefix}${me.displayName}` : object.name

const projectKind = (kind: Omit<Kind<'project'>, 'needs' | 'parentRef'>): Kind<'project'> => ({
  needs: 'project',
  parentRef: (project) => project.key,
  ...kind,
})

export const sampleKinds: Record<SampleObjectType, AnyKind> = {
  component: projectKind({
    create: async ({ ports, me, parent }, name) =>
      (
        await ports.jira.createComponent({
          name,
          description,
          projectKey: parent.key,
          leadAccountId: me.accountId,
        })
      ).id,
    candidates: ({ ports, parent }) => ports.jira.listComponents(parent.key),
    remove: (ports, id) => ports.jira.deleteComponent(id),
  }),
  work_item: projectKind({
    create: async ({ ports, me, parent }, name) =>
      (
        await ports.jira.createWorkItem({
          projectId: parent.id,
          typeId: parent.workItemTypeId,
          summary: name,
          assigneeAccountId: me.accountId,
          labels: [sampleLabel],
        })
      ).id,
    candidates: async ({ ports, me, parent }) =>
      summariesAsNames(await ports.jira.listWorkItemsReportedBy(parent.key, me.accountId)),
    remove: (ports, id) => ports.jira.deleteWorkItem(id),
  }),
  filter: projectKind({
    create: async ({ ports, parent }, name) =>
      (
        await ports.jira.createFilter({
          name,
          description,
          jql: `project = "${parent.key}" AND labels = "${sampleLabel}" ORDER BY created DESC`,
          projectId: parent.id,
        })
      ).id,
    candidates: ({ ports, me }, name) => ports.jira.findFilters(name, me.accountId),
    remove: (ports, id) => ports.jira.deleteFilter(id),
  }),
  dashboard: projectKind({
    create: async ({ ports, parent }, name) =>
      (await ports.jira.createDashboard({ name, description, projectId: parent.id })).id,
    candidates: ({ ports, me }, name) => ports.jira.findDashboards(name, me.accountId),
    remove: (ports, id) => ports.jira.deleteDashboard(id),
  }),
  page: {
    needs: 'space',
    parentRef: (space) => space.id,
    create: async ({ ports, parent }, name) =>
      (
        await ports.confluence.createPage({
          spaceId: parent.id,
          title: name,
          storageBody: pageBody,
        })
      ).id,
    candidates: async ({ ports, parent }, name) =>
      (await ports.confluence.findPages(parent.id, name)).map(({ id, title }) => ({
        id,
        name: title,
      })),
    remove: 'kept',
  },
  request: {
    needs: 'desk',
    parentRef: (desk) => desk.projectKey,
    create: async ({ ports, parent }, name) =>
      (
        await ports.jsm.createRequest({
          serviceDeskId: parent.id,
          requestTypeId: parent.requestTypeId,
          summary: name,
        })
      ).issueId,
    candidates: async ({ ports, me, parent }) =>
      summariesAsNames(await ports.jira.listWorkItemsReportedBy(parent.projectKey, me.accountId)),
    remove: (ports, id) => ports.jira.deleteWorkItem(id),
  },
}

const bind = <P extends Prerequisite>(
  kind: Kind<P>,
  parent: Parents[P] | null,
  { ports, plan }: SampleContext,
): BoundKind | null => {
  if (parent === null) return null
  const made: Made<P> = { ports, me: plan.me, parent }
  const find = async (object: SampleObject, taken: ReadonlySet<string>) => {
    const name = nameOf(object, plan.me)
    const candidates = await kind.candidates(made, name)
    return candidates.find((found) => found.name === name && !taken.has(found.id))?.id
  }
  return {
    parentRef: kind.parentRef(parent),
    find,
    // A kept page from an earlier sample is reused: Confluence refuses a second page
    // with the same title in one space.
    create: async (object) =>
      (kind.remove === 'kept' ? await find(object, new Set()) : undefined) ??
      kind.create(made, nameOf(object, plan.me)),
  }
}

export const sampleKindFor = (type: SampleObjectType, context: SampleContext): BoundKind | null => {
  const kind = sampleKinds[type]
  switch (kind.needs) {
    case 'project':
      return bind(kind, context.plan.project, context)
    case 'space':
      return bind(kind, context.plan.space, context)
    case 'desk':
      return bind(kind, context.plan.desk, context)
  }
}

export type PlannedObject = { object: SampleObject; kind: BoundKind }

export const plannedObjects = (context: SampleContext): PlannedObject[] =>
  sampleObjects.flatMap((object) => {
    const kind = sampleKindFor(object.type, context)
    return kind ? [{ object, kind }] : []
  })
