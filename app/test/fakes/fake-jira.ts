import { jiraAdapter } from '../../src/platform/atlassian/jira/jira-adapter'
import type {
  FilterReach,
  GlobalPermission,
  JiraPort,
  JiraProject,
  JiraReadRef,
  JiraUser,
  LedObject,
  Myself,
  DescribedObject,
  NamedObject,
  WorkItem,
  WorkItemType,
} from '../../src/platform/atlassian/jira/jira-port'
import { AppError } from '../../src/shared/errors'
import { failureQueue, type FailureQueue } from './failures'
import { pageFrom, tokenPageFrom } from './fake-paging'
import { recordedHttp, type Recordings } from './recorded-http'

export type FakeWorkItem = WorkItem & {
  projectKey: string
  reporter: string
  assignee: string | null
  labels: string[]
  hidden?: boolean
  open: boolean
  approvers: string[]
  commentAuthors: string[]
  daysSinceUpdate: number
}

export type FakeProject = JiraProject & {
  software: boolean
  lead: string | null
  blocksApps: boolean
  unassignable: string[]
  hidden?: boolean
  archived?: boolean
}

export type FakeShared = NamedObject & {
  description?: string
  owner: string
  projectId: string | null
  private?: boolean
}

export type FakeComponent = NamedObject & {
  description?: string
  projectKey: string
  lead: string | null
}

export type FakeVersion = NamedObject & {
  projectKey: string
  driver: string | null
  released: boolean
}

export type JiraState = {
  globalPermissions: GlobalPermission[]
  agentIn: string[]
  users: JiraUser[]
  myself: Myself
  projects: FakeProject[]
  workItemTypes: Record<string, WorkItemType[]>
  workItems: FakeWorkItem[]
  filters: FakeShared[]
  dashboards: FakeShared[]
  components: FakeComponent[]
  versions: FakeVersion[]
  nextId: number
}

export type FakeBulkTask = {
  id: string
  workItemIds: string[]
  accountId: string
  pollsLeft: number
  refused: string[] | null
}

export type FakeJira = JiraPort &
  FailureQueue<keyof JiraPort> & {
    state: JiraState
    addRequest: (projectKey: string, summary: string) => WorkItem
    bulk: { runningPolls: number; tasks: FakeBulkTask[] }
  }

const notVisible = (): never => {
  throw new AppError('NOT_VISIBLE')
}

const refused = (): never => {
  throw new AppError('REFUSED')
}

const without = (items: { id: string }[], id: string): void => {
  const index = items.findIndex((item) => item.id === id)
  if (index < 0) notVisible()
  items.splice(index, 1)
}

const named = ({ id, name }: NamedObject): NamedObject => ({ id, name })

const described = (object: NamedObject & { description?: string }): DescribedObject => ({
  ...named(object),
  description: object.description ?? '',
})

const nameMatches = (name: string, query: string) =>
  name.toLowerCase().includes(query.toLowerCase())

const byKey = (a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key)

const byNumber = (a: { id: string }, b: { id: string }) => Number(a.id) - Number(b.id)

const asWorkItem = ({ id, key, summary }: FakeWorkItem): WorkItem => ({ id, key, summary })

const led = ({ id, name }: NamedObject, lead: string | null): LedObject => ({
  id,
  name,
  leadAccountId: lead,
})

export const fakeJira = (initial: JiraState): FakeJira => {
  const state = structuredClone(initial)
  const failures = failureQueue<keyof JiraPort>()
  const nextId = () => String((state.nextId += 1))
  const project = (id: string) =>
    state.projects.find((p) => p.id === id && p.software) ?? notVisible()
  const projectByKey = (key: string) =>
    state.projects.find((p) => p.key === key || p.id === key) ?? notVisible()
  const person = (accountId: string) =>
    state.users.find(
      (user) => user.accountId === accountId && user.active && user.accountType === 'atlassian',
    )
  const found = <Item extends { id: string }>(items: Item[], id: string) =>
    items.find((item) => item.id === id) ?? notVisible()
  const bulk = { runningPolls: 0, tasks: [] as FakeBulkTask[] }
  const assignable = (item: FakeWorkItem, accountId: string) => {
    const owner = state.projects.find((p) => p.key === item.projectKey)
    return person(accountId) !== undefined && !owner?.unassignable.includes(accountId)
  }
  const finish = (task: FakeBulkTask) => {
    const items = state.workItems.filter(({ id }) => task.workItemIds.includes(id))
    const refusedIds = items.filter((item) => !assignable(item, task.accountId)).map(({ id }) => id)
    for (const item of items) {
      if (!refusedIds.includes(item.id)) item.assignee = task.accountId
    }
    task.refused = refusedIds
  }
  const workItems = (keep: (item: FakeWorkItem) => boolean, token: string | null) =>
    tokenPageFrom(state.workItems.filter(keep).sort(byNumber).map(asWorkItem), token)
  const addWorkItem = (
    projectKey: string,
    item: Pick<FakeWorkItem, 'summary' | 'reporter' | 'assignee' | 'labels'>,
  ) => {
    const id = nextId()
    const created: FakeWorkItem = {
      ...item,
      id,
      key: `${projectKey}-${id}`,
      projectKey,
      open: true,
      approvers: [],
      commentAuthors: [],
      daysSinceUpdate: 0,
    }
    state.workItems.push(created)
    return { id, key: created.key, summary: created.summary }
  }
  const answer = failures.answer
  const shared = (row: FakeShared) => !row.private || row.owner === state.myself.accountId
  const openProject = (row: FakeProject) => !row.hidden
  const shown = ({ kind, id, projectKey }: JiraReadRef, reach: FilterReach): boolean => {
    const inProject = (rows: (FakeComponent | FakeVersion)[]) =>
      state.projects.some((row) => row.key === projectKey && openProject(row)) &&
      rows.some((row) => row.id === id && row.projectKey === projectKey)
    const everyFilter = reach === 'all' && state.globalPermissions.includes('ADMINISTER')
    switch (kind) {
      case 'issue':
        return state.workItems.some((row) => row.id === id && !row.hidden)
      case 'project':
        return state.projects.some((row) => row.id === id && openProject(row))
      case 'component':
        return inProject(state.components)
      case 'version':
        return inProject(state.versions)
      case 'filter':
        return state.filters.some((row) => row.id === id && (everyFilter || shared(row)))
      case 'dashboard':
        return state.dashboards.some((row) => row.id === id && shared(row))
    }
  }

  return {
    failNext: failures.failNext,
    state,
    readable: (refs, reach) =>
      failures.answer('readable', () =>
        refs.filter((ref) => shown(ref, reach)).map(({ kind, id }) => `${kind}/${id}`),
      ),
    bulk,
    addRequest: (projectKey, summary) =>
      addWorkItem(projectKey, {
        summary,
        reporter: state.myself.accountId,
        assignee: null,
        labels: [],
      }),
    hasGlobalPermission: (permission) =>
      answer('hasGlobalPermission', () => state.globalPermissions.includes(permission)),
    hasPermissionOn: (issueKey) =>
      answer('hasPermissionOn', () => {
        const item = state.workItems.find(({ key }) => key === issueKey) ?? notVisible()
        return state.agentIn.includes(item.projectKey)
      }),
    listUsers: (max) =>
      answer('listUsers', () => state.users.slice(0, max).map((user) => ({ ...user }))),
    getMyself: () => answer('getMyself', () => ({ ...state.myself })),
    findSoftwareProject: () =>
      answer('findSoftwareProject', () => {
        const [first] = state.projects.filter(({ software }) => software).sort(byKey)
        return first && { id: first.id, key: first.key, name: first.name }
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
          .map(({ id, key, summary, labels }) => ({ id, key, summary, labels: [...labels] })),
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
          description: filter.description,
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
          .map(described),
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
          description: dashboard.description,
          owner: state.myself.accountId,
          projectId: dashboard.projectId,
        }
        state.dashboards.push(created)
        return named(created)
      }),
    findDashboards: (name, owner) =>
      answer('findDashboards', () =>
        state.dashboards
          .filter(
            (dashboard) =>
              !dashboard.private && dashboard.owner === owner && nameMatches(dashboard.name, name),
          )
          .map(described),
      ),
    deleteDashboard: (id) =>
      answer('deleteDashboard', () => {
        // Gate B: Jira answers 400 when the dashboard now belongs to someone else.
        if (found(state.dashboards, id).owner !== state.myself.accountId) refused()
        without(state.dashboards, id)
      }),
    createComponent: (component) =>
      answer('createComponent', () => {
        const created = {
          id: nextId(),
          name: component.name,
          description: component.description,
          projectKey: component.projectKey,
          lead: component.leadAccountId,
        }
        state.components.push(created)
        return named(created)
      }),
    listComponents: (projectKey) =>
      answer('listComponents', () =>
        state.components.filter((component) => component.projectKey === projectKey).map(described),
      ),
    deleteComponent: (id) =>
      answer('deleteComponent', () => {
        without(state.components, id)
      }),
    getUser: (accountId) =>
      answer('getUser', () => {
        const user = state.users.find((known) => known.accountId === accountId)
        return user ? { ...user } : notVisible()
      }),
    findOpenWorkItemsAssignedTo: (accountId, token) =>
      answer('findOpenWorkItemsAssignedTo', () =>
        workItems((item) => item.open && item.assignee === accountId, token),
      ),
    listProjects: (startAt) =>
      answer('listProjects', () =>
        pageFrom(
          [...state.projects]
            .sort(byKey)
            .map(({ id, key, name, lead }) => ({ id, key, name, leadAccountId: lead })),
          startAt,
        ),
      ),
    listComponentLeads: (projectKey, startAt) =>
      answer('listComponentLeads', () => {
        projectByKey(projectKey)
        return pageFrom(
          state.components
            .filter((component) => component.projectKey === projectKey)
            .map((component) => led(component, component.lead)),
          startAt,
        )
      }),
    listUnreleasedVersions: (projectKey, startAt) =>
      answer('listUnreleasedVersions', () => {
        projectByKey(projectKey)
        return pageFrom(
          state.versions
            .filter((version) => version.projectKey === projectKey && !version.released)
            .map((version) => led(version, version.driver)),
          startAt,
        )
      }),
    findFiltersOwnedBy: (accountId, startAt, reach) =>
      answer('findFiltersOwnedBy', () => {
        if (reach === 'all' && !state.globalPermissions.includes('ADMINISTER')) refused()
        const owned = state.filters.filter(
          (filter) => filter.owner === accountId && (reach === 'all' || filter.private !== true),
        )
        return pageFrom(owned.map(named), startAt)
      }),
    findDashboardsOwnedBy: (accountId, startAt) =>
      answer('findDashboardsOwnedBy', () =>
        pageFrom(
          state.dashboards
            .filter((dashboard) => !dashboard.private && dashboard.owner === accountId)
            .map(named),
          startAt,
        ),
      ),
    findOpenRequestsReportedBy: (projectKeys, accountId, token) =>
      answer('findOpenRequestsReportedBy', () =>
        workItems(
          (item) =>
            item.open && item.reporter === accountId && projectKeys.includes(item.projectKey),
          token,
        ),
      ),
    findRequestsAwaitingApprovalBy: (projectKeys, accountId, token) =>
      answer('findRequestsAwaitingApprovalBy', () =>
        workItems(
          (item) =>
            item.open &&
            item.approvers.includes(accountId) &&
            projectKeys.includes(item.projectKey),
          token,
        ),
      ),
    anyContentBlocked: () =>
      answer('anyContentBlocked', () => state.projects.some(({ blocksApps }) => blocksApps)),
    projectsBlockingApps: (projectIds) =>
      answer('projectsBlockingApps', () =>
        state.projects
          .filter(({ id, blocksApps }) => blocksApps && projectIds.includes(id))
          .map(({ id }) => id),
      ),
    listCommentAuthors: (workItemId) =>
      answer('listCommentAuthors', () => [
        ...(state.workItems.find(({ id }) => id === workItemId) ?? notVisible()).commentAuthors,
      ]),
    getProjectLead: (projectIdOrKey) =>
      answer('getProjectLead', () => projectByKey(projectIdOrKey).lead),
    listRecentAssignees: (projectKey, leaverAccountId) =>
      answer('listRecentAssignees', () => {
        projectByKey(projectKey)
        return state.workItems
          .filter(
            (item) =>
              item.projectKey === projectKey &&
              item.assignee !== leaverAccountId &&
              item.daysSinceUpdate <= 90,
          )
          .sort((a, b) => a.daysSinceUpdate - b.daysSinceUpdate || byNumber(b, a))
          .flatMap(({ assignee }) => assignee ?? [])
      }),
    changeProjectLead: (projectIdOrKey, accountId) =>
      answer('changeProjectLead', () => {
        const project = projectByKey(projectIdOrKey)
        if (person(accountId) === undefined) refused()
        project.lead = accountId
      }),
    readComponentLead: (componentId) =>
      answer('readComponentLead', () => found(state.components, componentId).lead),
    changeComponentLead: (componentId, accountId) =>
      answer('changeComponentLead', () => {
        const component = found(state.components, componentId)
        if (person(accountId) === undefined) refused()
        component.lead = accountId
      }),
    readFilterOwner: (filterId) =>
      answer('readFilterOwner', () => found(state.filters, filterId).owner).catch(
        (error: unknown) => {
          // Jira answers 400, not 404, for a filter it cannot find or show the caller.
          throw error instanceof AppError && error.code === 'REFUSED'
            ? new AppError('NOT_VISIBLE')
            : error
        },
      ),
    changeFilterOwner: (filterId, accountId) =>
      answer('changeFilterOwner', () => {
        const filter = found(state.filters, filterId)
        if (person(accountId) === undefined) notVisible()
        const clash = state.filters.some(
          (other) =>
            other.owner === accountId && other.name.toLowerCase() === filter.name.toLowerCase(),
        )
        if (clash) refused()
        filter.owner = accountId
      }),
    readDashboardOwner: (dashboardId) =>
      answer('readDashboardOwner', () => {
        const dashboard = found(state.dashboards, dashboardId)
        return dashboard.private ? notVisible() : dashboard.owner
      }),
    changeDashboardOwner: (dashboardId, accountId) =>
      answer('changeDashboardOwner', () => {
        const dashboard = state.dashboards.find(({ id }) => id === dashboardId) ?? refused()
        if (person(accountId) === undefined) refused()
        dashboard.owner = accountId
      }),
    readAssignees: (workItemIds) =>
      answer('readAssignees', () => {
        const hidden = new Set(state.projects.filter((p) => p.archived).map(({ key }) => key))
        return Object.fromEntries(
          state.workItems
            .filter(
              ({ id, projectKey }) =>
                workItemIds.slice(0, 50).includes(id) && !hidden.has(projectKey),
            )
            .map(({ id, assignee }) => [id, assignee]),
        )
      }),
    assignWorkItems: (workItemIds, accountId) =>
      answer('assignWorkItems', () => {
        const id = nextId()
        bulk.tasks.push({
          id,
          workItemIds: [...workItemIds],
          accountId,
          pollsLeft: bulk.runningPolls,
          refused: null,
        })
        return id
      }),
    readBulkTask: (taskId) =>
      answer('readBulkTask', () => {
        const task = found(bulk.tasks, taskId)
        if (task.pollsLeft > 0) {
          task.pollsLeft -= 1
          return { state: 'running' as const, refused: [] }
        }
        if (task.refused === null) finish(task)
        return { state: 'finished' as const, refused: [...(task.refused ?? [])] }
      }),
    isAssignable: (projectKey, accountId) =>
      answer('isAssignable', () => {
        const { unassignable } = projectByKey(projectKey)
        const user = state.users.find((known) => known.accountId === accountId)
        return (
          user !== undefined &&
          user.active &&
          user.accountType === 'atlassian' &&
          !unassignable.includes(accountId)
        )
      }),
  }
}

export const sampleFilterName = 'Sample: team sprint filter'
export const sampleDashboardName = 'Sample: team dashboard'

export const recordedServiceProjects = ['ITH']

const recordedItems = (
  items: WorkItem[],
  projectKey: (item: WorkItem) => string,
  fields: Partial<FakeWorkItem>,
): FakeWorkItem[] =>
  items.map((item) => ({
    ...item,
    projectKey: projectKey(item),
    reporter: '',
    assignee: null,
    labels: [],
    open: true,
    approvers: [],
    commentAuthors: [],
    daysSinceUpdate: 0,
    ...fields,
  }))

const projectOfKey = (key: string) => key.split('-')[0] ?? ''

const keyPrefix = ({ key }: WorkItem) => projectOfKey(key)

export const recordedRequestKey = 'ITH-5'

export const jiraStateFrom = async (recordings: Recordings): Promise<JiraState> => {
  const jira = jiraAdapter(recordedHttp(recordings))
  const myself = await jira.getMyself()
  const me = myself.accountId
  const software = await jira.findSoftwareProject()
  const listed = (await jira.listProjects(0)).values
  const blocking = new Set(await jira.projectsBlockingApps(listed.map(({ id }) => id)))
  const projects = listed.map(({ id, key, name, leadAccountId }) => ({
    id,
    key,
    name,
    software: id === software?.id,
    lead: leadAccountId,
    blocksApps: blocking.has(id),
    unassignable: [],
  }))
  const perProject = async <Value>(list: (key: string) => Promise<Value[]>) =>
    (
      await Promise.all(projects.map(async ({ key }) => (await list(key)).map((v) => ({ v, key }))))
    ).flat()
  const reportedInSoftware = await Promise.all(
    (software ? (await jira.listWorkItemsReportedBy(software.key, me)).reverse() : []).map(
      async (item) => ({ item, commentAuthors: await jira.listCommentAuthors(item.id) }),
    ),
  )
  const requests = (await jira.findOpenRequestsReportedBy(recordedServiceProjects, me, null)).values
  const awaiting = (await jira.findRequestsAwaitingApprovalBy(recordedServiceProjects, me, null))
    .values
  const owned = (projectId: string | null) => (found: NamedObject) => ({
    ...found,
    owner: me,
    projectId,
  })
  return {
    globalPermissions: (await jira.hasGlobalPermission('ADMINISTER')) ? ['ADMINISTER'] : [],
    agentIn: (await jira.hasPermissionOn(recordedRequestKey, 'SERVICEDESK_AGENT'))
      ? [projectOfKey(recordedRequestKey)]
      : [],
    users: await jira.listUsers(1000),
    myself,
    projects,
    workItemTypes: software ? { [software.id]: await jira.listWorkItemTypes(software.id) } : {},
    workItems: [
      ...reportedInSoftware.flatMap(({ item, commentAuthors }) =>
        recordedItems([item], keyPrefix, {
          reporter: me,
          assignee: me,
          commentAuthors,
          labels: item.labels,
        }),
      ),
      ...recordedItems(requests, keyPrefix, { reporter: me }),
      ...recordedItems(awaiting, keyPrefix, { approvers: [me] }),
    ],
    filters: (await jira.findFilters(sampleFilterName, me)).map(owned(null)),
    dashboards: (await jira.findDashboards(sampleDashboardName, me)).map(owned(null)),
    components: (
      await perProject(async (key) => (await jira.listComponentLeads(key, 0)).values)
    ).map(({ v, key }) => ({ id: v.id, name: v.name, projectKey: key, lead: v.leadAccountId })),
    versions: (
      await perProject(async (key) => (await jira.listUnreleasedVersions(key, 0)).values)
    ).map(({ v, key }) => ({
      id: v.id,
      name: v.name,
      projectKey: key,
      driver: v.leadAccountId,
      released: false,
    })),
    nextId: 20000,
  }
}
