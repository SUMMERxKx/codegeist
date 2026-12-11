import { jiraAdapter } from '../../src/platform/atlassian/jira/jira-adapter'
import type {
  GlobalPermission,
  JiraPort,
  JiraProject,
  JiraUser,
  Myself,
  NamedObject,
  WorkItem,
  WorkItemType,
} from '../../src/platform/atlassian/jira/jira-port'
import { AppError } from '../../src/shared/errors'
import { failureQueue, type FailureQueue } from './failures'
import { recordedHttp, type Recordings } from './recorded-http'

export type FakeWorkItem = WorkItem & {
  projectKey: string
  reporter: string
  assignee: string | null
  labels: string[]
}

export type FakeShared = NamedObject & { owner: string; projectId: string | null }

export type FakeComponent = NamedObject & { projectKey: string; lead: string | null }

export type JiraState = {
  globalPermissions: GlobalPermission[]
  users: JiraUser[]
  myself: Myself
  softwareProjects: JiraProject[]
  workItemTypes: Record<string, WorkItemType[]>
  workItems: FakeWorkItem[]
  filters: FakeShared[]
  dashboards: FakeShared[]
  components: FakeComponent[]
  nextId: number
}

export type FakeJira = JiraPort &
  FailureQueue<keyof JiraPort> & {
    state: JiraState
    addRequest: (projectKey: string, summary: string) => WorkItem
  }

const notVisible = (): never => {
  throw new AppError('NOT_VISIBLE')
}

const without = (items: { id: string }[], id: string): void => {
  const index = items.findIndex((item) => item.id === id)
  if (index < 0) notVisible()
  items.splice(index, 1)
}

const named = ({ id, name }: NamedObject): NamedObject => ({ id, name })

const nameMatches = (name: string, query: string) =>
  name.toLowerCase().includes(query.toLowerCase())

export const fakeJira = (initial: JiraState): FakeJira => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof JiraPort>()
  const nextId = () => String((state.nextId += 1))
  const project = (id: string) => state.softwareProjects.find((p) => p.id === id) ?? notVisible()
  const addWorkItem = (
    projectKey: string,
    item: Omit<FakeWorkItem, 'id' | 'key' | 'projectKey'>,
  ) => {
    const id = nextId()
    const created = { ...item, id, key: `${projectKey}-${id}`, projectKey }
    state.workItems.push(created)
    return { id, key: created.key, summary: created.summary }
  }
  const answer = failures.answer

  return {
    failNext: failures.failNext,
    state,
    addRequest: (projectKey, summary) =>
      addWorkItem(projectKey, {
        summary,
        reporter: state.myself.accountId,
        assignee: null,
        labels: [],
      }),
    hasGlobalPermission: (permission) =>
      answer('hasGlobalPermission', () => state.globalPermissions.includes(permission)),
    listUsers: (max) =>
      answer('listUsers', () => state.users.slice(0, max).map((user) => ({ ...user }))),
    getMyself: () => answer('getMyself', () => ({ ...state.myself })),
    findSoftwareProject: () =>
      answer('findSoftwareProject', () => {
        const [first] = [...state.softwareProjects].sort((a, b) => a.key.localeCompare(b.key))
        return first && { ...first }
      }),
    listWorkItemTypes: (projectId) =>
      answer('listWorkItemTypes', () =>
        (state.workItemTypes[projectId] ?? []).map((type) => ({ ...type })),
      ),
    createWorkItem: (item) =>
      answer('createWorkItem', () =>
        addWorkItem(project(item.projectId).key, {
          summary: item.summary,
          reporter: state.myself.accountId,
          assignee: item.assigneeAccountId,
          labels: [...item.labels],
        }),
      ),
    listWorkItemsReportedBy: (projectKey, accountId) =>
      answer('listWorkItemsReportedBy', () =>
        state.workItems
          .filter((item) => item.projectKey === projectKey && item.reporter === accountId)
          .reverse()
          .map(({ id, key, summary }) => ({ id, key, summary })),
      ),
    deleteWorkItem: (id) =>
      answer('deleteWorkItem', () => {
        without(state.workItems, id)
      }),
    createFilter: (filter) =>
      answer('createFilter', () => {
        project(filter.projectId)
        const created = {
          id: nextId(),
          name: filter.name,
          owner: state.myself.accountId,
          projectId: filter.projectId,
        }
        state.filters.push(created)
        return named(created)
      }),
    findFilters: (name, owner) =>
      answer('findFilters', () =>
        state.filters
          .filter((filter) => filter.owner === owner && nameMatches(filter.name, name))
          .map(named),
      ),
    deleteFilter: (id) =>
      answer('deleteFilter', () => {
        without(state.filters, id)
      }),
    createDashboard: (dashboard) =>
      answer('createDashboard', () => {
        project(dashboard.projectId)
        const created = {
          id: nextId(),
          name: dashboard.name,
          owner: state.myself.accountId,
          projectId: dashboard.projectId,
        }
        state.dashboards.push(created)
        return named(created)
      }),
    findDashboards: (name, owner) =>
      answer('findDashboards', () =>
        state.dashboards
          .filter((dashboard) => dashboard.owner === owner && nameMatches(dashboard.name, name))
          .map(named),
      ),
    deleteDashboard: (id) =>
      answer('deleteDashboard', () => {
        without(state.dashboards, id)
      }),
    createComponent: (component) =>
      answer('createComponent', () => {
        const created = {
          id: nextId(),
          name: component.name,
          projectKey: component.projectKey,
          lead: component.leadAccountId,
        }
        state.components.push(created)
        return named(created)
      }),
    listComponents: (projectKey) =>
      answer('listComponents', () =>
        state.components.filter((component) => component.projectKey === projectKey).map(named),
      ),
    deleteComponent: (id) =>
      answer('deleteComponent', () => {
        without(state.components, id)
      }),
  }
}

export const sampleFilterName = 'Sample: team sprint filter'
export const sampleDashboardName = 'Sample: team dashboard'

export const jiraStateFrom = async (recordings: Recordings): Promise<JiraState> => {
  const jira = jiraAdapter(recordedHttp(recordings))
  const myself = await jira.getMyself()
  const project = await jira.findSoftwareProject()
  const softwareProjects = project ? [project] : []
  const owned = (projectId: string | null) => (found: NamedObject) => ({
    ...found,
    owner: myself.accountId,
    projectId,
  })
  return {
    globalPermissions: (await jira.hasGlobalPermission('ADMINISTER')) ? ['ADMINISTER'] : [],
    users: await jira.listUsers(1000),
    myself,
    softwareProjects,
    workItemTypes: Object.fromEntries(
      await Promise.all(
        softwareProjects.map(async ({ id }) => [id, await jira.listWorkItemTypes(id)] as const),
      ),
    ),
    workItems: (
      await Promise.all(
        softwareProjects.map(async ({ key }) =>
          (await jira.listWorkItemsReportedBy(key, myself.accountId))
            .map((item) => ({
              ...item,
              projectKey: key,
              reporter: myself.accountId,
              assignee: myself.accountId,
              labels: [],
            }))
            .reverse(),
        ),
      )
    ).flat(),
    filters: (await jira.findFilters(sampleFilterName, myself.accountId)).map(owned(null)),
    dashboards: (await jira.findDashboards(sampleDashboardName, myself.accountId)).map(owned(null)),
    components: (
      await Promise.all(
        softwareProjects.map(async ({ key }) =>
          (await jira.listComponents(key)).map((component) => ({
            ...component,
            projectKey: key,
            lead: null,
          })),
        ),
      )
    ).flat(),
    nextId: 20000,
  }
}
