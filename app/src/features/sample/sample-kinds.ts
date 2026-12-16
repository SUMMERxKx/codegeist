import type { DescribedObject, Myself } from '../../platform/atlassian/jira/jira-port'
import type { SampleObjectType } from '../../platform/db/sample-records-port'
import type { PageSpace } from '../settings/page-space'
import type { SampleDesk, SamplePlan, SampleProject } from './plan-sample'
import {
  requestPrefix,
  sampleLabel,
  sampleObjects,
  sampleReference,
  type SampleObject,
} from './sample-objects'
import type { SamplePorts } from './sample-ports'

type Parents = { project: SampleProject; space: PageSpace; desk: SampleDesk }

type Prerequisite = keyof Parents

type Made<P extends Prerequisite> = { ports: SamplePorts; me: Myself; parent: Parents[P] }

// What an object is called, and the text in it that can carry Handover's reference.
type Candidate = { id: string; name: string; carries: string }

type Kind<P extends Prerequisite> = {
  needs: P
  // Jira and Confluence refuse a second one of these with the same name.
  namedOnce: boolean
  parentRef: (parent: Parents[P]) => string
  create: (made: Made<P>, name: string, reference: string) => Promise<string>
  candidates: (made: Made<P>, name: string) => Promise<Candidate[]>
  remove: ((ports: SamplePorts, refId: string) => Promise<void>) | 'kept'
}

type AnyKind = { [P in Prerequisite]: Kind<P> }[Prerequisite]

export type BoundKind = {
  parentRef: string
  create: (object: SampleObject, marker: string, nameTaken: boolean) => Promise<string>
  findMade: (object: SampleObject, marker: string) => Promise<string[]>
  // What already has the name this object needs to itself.
  nameHolders: (object: SampleObject) => Promise<string[]>
}

export type SampleContext = { ports: SamplePorts; plan: SamplePlan }

const description = (reference: string) =>
  `Made by Handover for Try it on yourself. Remove sample data deletes it. Reference: ${reference}`

const pageBody = (reference: string) =>
  '<p>Made by Handover for Try it on yourself, owned by you so a handover can move it.</p>' +
  '<p>Remove sample data leaves this page in place. Delete it when you no longer need it.</p>' +
  `<p>Reference: ${reference}</p>`

const byDescription = (objects: DescribedObject[]): Candidate[] =>
  objects.map(({ id, name, description: carries }) => ({ id, name, carries }))

const nameOf = (object: SampleObject, me: Myself) =>
  object.type === 'request' ? `${requestPrefix}${me.displayName}` : object.name

const withReference = (name: string, reference: string) => `${name} (${reference})`

const projectKind = (kind: Omit<Kind<'project'>, 'needs' | 'parentRef'>): Kind<'project'> => ({
  needs: 'project',
  parentRef: (project) => project.key,
  ...kind,
})

export const sampleKinds: Record<SampleObjectType, AnyKind> = {
  component: projectKind({
    namedOnce: true,
    create: async ({ ports, me, parent }, name, reference) =>
      (
        await ports.jira.createComponent({
          name,
          description: description(reference),
          projectKey: parent.key,
          leadAccountId: me.accountId,
        })
      ).id,
    candidates: async ({ ports, parent }) =>
      byDescription(await ports.jira.listComponents(parent.key)),
    remove: (ports, id) => ports.jira.deleteComponent(id),
  }),
  work_item: projectKind({
    namedOnce: false,
    create: async ({ ports, me, parent }, name, reference) =>
      (
        await ports.jira.createWorkItem({
          projectId: parent.id,
          typeId: parent.workItemTypeId,
          summary: name,
          assigneeAccountId: me.accountId,
          labels: [sampleLabel, reference],
        })
      ).id,
    candidates: async ({ ports, me, parent }) =>
      (await ports.jira.listWorkItemsReportedBy(parent.key, me.accountId)).map(
        ({ id, summary, labels }) => ({ id, name: summary, carries: labels.join(' ') }),
      ),
    remove: (ports, id) => ports.jira.deleteWorkItem(id),
  }),
  filter: projectKind({
    namedOnce: true,
    create: async ({ ports, parent }, name, reference) =>
      (
        await ports.jira.createFilter({
          name,
          description: description(reference),
          jql: `project = "${parent.key}" AND labels = "${sampleLabel}" ORDER BY created DESC`,
          projectId: parent.id,
        })
      ).id,
    candidates: async ({ ports, me }, name) =>
      byDescription(await ports.jira.findFilters(name, me.accountId)),
    remove: (ports, id) => ports.jira.deleteFilter(id),
  }),
  dashboard: projectKind({
    namedOnce: true,
    create: async ({ ports, parent }, name, reference) =>
      (
        await ports.jira.createDashboard({
          name,
          description: description(reference),
          projectId: parent.id,
        })
      ).id,
    candidates: async ({ ports, me }, name) =>
      byDescription(await ports.jira.findDashboards(name, me.accountId)),
    remove: (ports, id) => ports.jira.deleteDashboard(id),
  }),
  page: {
    needs: 'space',
    namedOnce: true,
    parentRef: (space) => space.id,
    create: async ({ ports, parent }, name, reference) =>
      (
        await ports.confluence.createPage({
          spaceId: parent.id,
          title: name,
          storageBody: pageBody(reference),
        })
      ).id,
    candidates: async ({ ports, parent }, name) =>
      (await ports.confluence.findPages(parent.id, name)).map(({ id, title, storageBody }) => ({
        id,
        name: title,
        carries: storageBody,
      })),
    remove: 'kept',
  },
  // A request type is only known to take a summary, so the summary carries the reference.
  request: {
    needs: 'desk',
    namedOnce: false,
    parentRef: (desk) => desk.projectKey,
    create: async ({ ports, parent }, name, reference) =>
      (
        await ports.jsm.createRequest({
          serviceDeskId: parent.id,
          requestTypeId: parent.requestTypeId,
          summary: withReference(name, reference),
        })
      ).issueId,
    candidates: async ({ ports, me, parent }) =>
      (await ports.jira.listWorkItemsReportedBy(parent.projectKey, me.accountId)).map(
        ({ id, summary }) => ({ id, name: summary, carries: summary }),
      ),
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
  const named = async (name: string) =>
    (await kind.candidates(made, name)).filter((found) => found.name === name)
  return {
    parentRef: kind.parentRef(parent),
    nameHolders: async (object) =>
      kind.namedOnce ? (await named(nameOf(object, plan.me))).map(({ id }) => id) : [],
    // A copy someone makes carries the reference too, but under another name.
    findMade: async (object, marker) => {
      const name = nameOf(object, plan.me)
      const reference = sampleReference(marker)
      const found = [...(await named(name)), ...(await named(withReference(name, reference)))]
      return found.filter(({ carries }) => carries.includes(reference)).map(({ id }) => id)
    },
    create: (object, marker, nameTaken) => {
      const name = nameOf(object, plan.me)
      const reference = sampleReference(marker)
      return kind.create(made, nameTaken ? withReference(name, reference) : name, reference)
    },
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
