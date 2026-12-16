import { readableJira } from './readable-jira'
import { AppError } from '../../../shared/errors'
import { productPath, readJson, readNothing, type ProductHttp } from '../product-http'
import type { Paged } from '../paged'
import type {
  Assignees,
  BulkTask,
  FilterReach,
  GlobalPermission,
  JiraPort,
  JiraProject,
  JiraUser,
  LedObject,
  LedProject,
  Myself,
  DescribedObject,
  LabelledWorkItem,
  NamedObject,
  WorkItem,
  WorkItemPermission,
  WorkItemType,
} from './jira-port'

type MyPermissionsAnswer = {
  permissions?: Record<string, { havePermission?: boolean } | undefined>
}

type UserAnswer = {
  accountId: string
  displayName?: string
  emailAddress?: string
  accountType?: string
  active?: boolean
}

type Page<Value> = { values?: Value[]; isLast?: boolean }

type TokenPage<Value> = { issues?: Value[]; nextPageToken?: string | null }

type IssueAnswer = { id: string; key: string; fields?: { summary?: string; labels?: string[] } }

type LeadAnswer = { accountId?: string }

type ProjectAnswer = { id: string; key: string; name: string; lead?: LeadAnswer }

type LedAnswer = NamedAnswer & { lead?: LeadAnswer }

type VersionAnswer = NamedAnswer & { driver?: string }

type ProjectPolicies = {
  projectDataPolicies?: { id: string | number; dataPolicy?: { anyContentBlocked?: boolean } }[]
}

type NamedAnswer = { id: string | number; name: string }

type DescribedAnswer = NamedAnswer & { description?: string }

type CommentsAnswer = { comments?: { author?: LeadAnswer }[] }

type AssigneesAnswer = {
  issues?: { id: string; fields?: { assignee?: LeadAnswer | null } }[]
}

type OwnedAnswer = { owner?: LeadAnswer }

type EntityErrors = { entityErrors?: Record<string, unknown> }

type BulkTaskAnswer = { status?: string; failedAccessibleIssues?: Record<string, unknown> }

const usersPerPage = 100
const listLimit = 50
const workItemLimit = 100
export const commentLimit = 100
export const recentLimit = 100
export const scanPageSize = 50
export const assigneeBatch = 50

const unfinishedTasks: readonly (string | undefined)[] = ['ENQUEUED', 'RUNNING']

const accountTypeOf = (value: string | undefined): JiraUser['accountType'] =>
  value === 'atlassian' || value === 'app' || value === 'customer' ? value : 'unknown'

const toJiraUser = (user: UserAnswer): JiraUser => ({
  accountId: user.accountId,
  displayName: user.displayName ?? '',
  email: user.emailAddress === undefined || user.emailAddress === '' ? null : user.emailAddress,
  accountType: accountTypeOf(user.accountType),
  active: user.active === true,
})

const toNamed = ({ id, name }: NamedAnswer): NamedObject => ({ id: id.toString(), name })

const toDescribed = (answer: DescribedAnswer): DescribedObject => ({
  ...toNamed(answer),
  description: answer.description ?? '',
})

const sharedWithProject = (projectId: string) => [{ type: 'project', project: { id: projectId } }]

const toWorkItem = ({ id, key, fields }: IssueAnswer): WorkItem => ({
  id,
  key,
  summary: fields?.summary ?? '',
})

const jqlText = (value: string) => `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

const jqlList = (values: string[]) => values.map(jqlText).join(', ')

const nextStart = <Value>(startAt: number, page: Page<Value>): number | null => {
  const count = page.values?.length ?? 0
  return page.isLast === false && count > 0 ? startAt + count : null
}

const pageFrom = <Answer, Value>(
  startAt: number,
  page: Page<Answer>,
  map: (answer: Answer) => Value,
): Paged<Value, number> => ({
  values: (page.values ?? []).map(map),
  next: nextStart(startAt, page),
})

const ledBy = (lead: LeadAnswer | null | undefined) => lead?.accountId ?? null

const accountIdsOf = (people: (LeadAnswer | null | undefined)[]) =>
  people.flatMap((person) => ledBy(person) ?? [])

export const jiraAdapter = (http: ProductHttp): JiraPort => {
  const get = async (path: string) => readJson(await http({ method: 'GET', path }))
  const post = async (path: string, body: unknown) =>
    readJson(await http({ method: 'POST', path, body }))
  const remove = async (path: string) => {
    readNothing(await http({ method: 'DELETE', path }))
  }
  const put = async (path: string, body: unknown) => {
    const answer = await http({ method: 'PUT', path, body })
    return answer.status === 204 ? undefined : readJson(answer)
  }
  const ownerOf = async (path: string) => ledBy(((await get(path)) as OwnedAnswer).owner)

  const hasGlobalPermission = async (permission: GlobalPermission) => {
    const body = (await get(
      productPath`/rest/api/3/mypermissions?permissions=${permission}`,
    )) as MyPermissionsAnswer
    return body.permissions?.[permission]?.havePermission === true
  }

  const hasPermissionOn = async (issueKey: string, permission: WorkItemPermission) => {
    const body = (await get(
      productPath`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=${permission}`,
    )) as MyPermissionsAnswer
    return body.permissions?.[permission]?.havePermission === true
  }

  const listUsers = async (max: number) => {
    const users: JiraUser[] = []
    for (let startAt = 0; startAt < max; startAt += usersPerPage) {
      const page = (await get(
        productPath`/rest/api/3/users/search?startAt=${startAt}&maxResults=${usersPerPage}`,
      )) as UserAnswer[]
      users.push(...page.map(toJiraUser))
      if (page.length < usersPerPage) break
    }
    return users.slice(0, max)
  }

  const getMyself = async (): Promise<Myself> => {
    const { accountId, displayName } = (await get('/rest/api/3/myself')) as Myself
    return { accountId, displayName }
  }

  const findSoftwareProject = async (): Promise<JiraProject | undefined> => {
    const page = (await get(
      '/rest/api/3/project/search?typeKey=software&action=create&orderBy=key&maxResults=1',
    )) as Page<JiraProject>
    const project = page.values?.[0]
    return project && { id: project.id, key: project.key, name: project.name }
  }

  const listWorkItemTypes = async (projectId: string): Promise<WorkItemType[]> => {
    const body = (await get(
      productPath`/rest/api/3/issue/createmeta/${projectId}/issuetypes?maxResults=${listLimit}`,
    )) as { issueTypes?: WorkItemType[] }
    return (body.issueTypes ?? []).map(({ id, name, subtask }) => ({ id, name, subtask }))
  }

  const listWorkItemsReportedBy = async (
    projectKey: string,
    accountId: string,
  ): Promise<LabelledWorkItem[]> => {
    const jql = `project = "${projectKey}" AND reporter = "${accountId}" ORDER BY created DESC`
    const body = (await get(
      productPath`/rest/api/3/search/jql?jql=${jql}&fields=summary,labels&maxResults=${workItemLimit}`,
    )) as TokenPage<IssueAnswer>
    return (body.issues ?? []).map((issue) => ({
      ...toWorkItem(issue),
      labels: issue.fields?.labels ?? [],
    }))
  }

  const searchPage = async (jql: string, pageToken: string | null) => {
    const first = productPath`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=${scanPageSize}`
    const page = (await get(
      pageToken === null ? first : `${first}${productPath`&nextPageToken=${pageToken}`}`,
    )) as TokenPage<IssueAnswer>
    return { values: (page.issues ?? []).map(toWorkItem), next: page.nextPageToken ?? null }
  }

  const ownedPage = async (
    resource: 'filter' | 'dashboard',
    accountId: string,
    startAt: number,
    reach: FilterReach,
  ) => {
    const admin = reach === 'all' ? '&overrideSharePermissions=true' : ''
    const page = (await get(
      `${productPath`/rest/api/3/${resource}/search?accountId=${accountId}&startAt=${startAt}&maxResults=${scanPageSize}`}${admin}`,
    )) as Page<NamedAnswer>
    return pageFrom(startAt, page, toNamed)
  }

  return {
    readable: (refs, reach) => readableJira(http, refs, reach),
    hasGlobalPermission,
    hasPermissionOn,
    listUsers,
    getMyself,
    findSoftwareProject,
    listWorkItemTypes,
    createWorkItem: async (item) => {
      const { id, key } = (await post('/rest/api/3/issue', {
        fields: {
          project: { id: item.projectId },
          issuetype: { id: item.typeId },
          summary: item.summary,
          assignee: { accountId: item.assigneeAccountId },
          labels: item.labels,
        },
      })) as { id: string; key: string }
      return { id, key, summary: item.summary }
    },
    listWorkItemsReportedBy,
    deleteWorkItem: (id) => remove(productPath`/rest/api/3/issue/${id}`),
    createFilter: async (filter) =>
      toNamed(
        (await post('/rest/api/3/filter', {
          name: filter.name,
          description: filter.description,
          jql: filter.jql,
          sharePermissions: sharedWithProject(filter.projectId),
        })) as NamedAnswer,
      ),
    findFilters: async (name, ownerAccountId) => {
      const page = (await get(
        productPath`/rest/api/3/filter/search?filterName=${name}&accountId=${ownerAccountId}&expand=description&maxResults=${listLimit}`,
      )) as Page<DescribedAnswer>
      return (page.values ?? []).map(toDescribed)
    },
    deleteFilter: (id) => remove(productPath`/rest/api/3/filter/${id}`),
    createDashboard: async (dashboard) =>
      toNamed(
        (await post('/rest/api/3/dashboard', {
          name: dashboard.name,
          description: dashboard.description,
          sharePermissions: sharedWithProject(dashboard.projectId),
          editPermissions: [],
        })) as NamedAnswer,
      ),
    findDashboards: async (name, ownerAccountId) => {
      const page = (await get(
        productPath`/rest/api/3/dashboard/search?dashboardName=${name}&accountId=${ownerAccountId}&expand=description&maxResults=${listLimit}`,
      )) as Page<DescribedAnswer>
      return (page.values ?? []).map(toDescribed)
    },
    deleteDashboard: (id) => remove(productPath`/rest/api/3/dashboard/${id}`),
    createComponent: async (component) =>
      toNamed(
        (await post('/rest/api/3/component', {
          name: component.name,
          description: component.description,
          project: component.projectKey,
          leadAccountId: component.leadAccountId,
          assigneeType: 'PROJECT_DEFAULT',
        })) as NamedAnswer,
      ),
    listComponents: async (projectKey) =>
      (
        (await get(productPath`/rest/api/3/project/${projectKey}/components`)) as DescribedAnswer[]
      ).map(toDescribed),
    deleteComponent: (id) => remove(productPath`/rest/api/3/component/${id}`),
    getUser: async (accountId) =>
      toJiraUser((await get(productPath`/rest/api/3/user?accountId=${accountId}`)) as UserAnswer),
    findOpenWorkItemsAssignedTo: (accountId, pageToken) =>
      searchPage(
        `assignee = ${jqlText(accountId)} AND statusCategory != Done ORDER BY key`,
        pageToken,
      ),
    listProjects: async (startAt): Promise<Paged<LedProject, number>> =>
      pageFrom(
        startAt,
        (await get(
          productPath`/rest/api/3/project/search?expand=lead&orderBy=key&startAt=${startAt}&maxResults=${scanPageSize}`,
        )) as Page<ProjectAnswer>,
        ({ id, key, name, lead }) => ({ id, key, name, leadAccountId: ledBy(lead) }),
      ),
    listComponentLeads: async (projectKey, startAt): Promise<Paged<LedObject, number>> =>
      pageFrom(
        startAt,
        (await get(
          productPath`/rest/api/3/project/${projectKey}/component?componentSource=jira&startAt=${startAt}&maxResults=${scanPageSize}`,
        )) as Page<LedAnswer>,
        ({ id, name, lead }) => ({ ...toNamed({ id, name }), leadAccountId: ledBy(lead) }),
      ),
    listUnreleasedVersions: async (projectKey, startAt): Promise<Paged<LedObject, number>> =>
      pageFrom(
        startAt,
        (await get(
          productPath`/rest/api/3/project/${projectKey}/version?status=unreleased&expand=driver&startAt=${startAt}&maxResults=${scanPageSize}`,
        )) as Page<VersionAnswer>,
        ({ id, name, driver }) => ({ ...toNamed({ id, name }), leadAccountId: driver ?? null }),
      ),
    findFiltersOwnedBy: (accountId, startAt, reach) =>
      ownedPage('filter', accountId, startAt, reach),
    findDashboardsOwnedBy: (accountId, startAt) =>
      ownedPage('dashboard', accountId, startAt, 'visible'),
    findOpenRequestsReportedBy: (projectKeys, accountId, pageToken) =>
      searchPage(
        `project IN (${jqlList(projectKeys)}) AND reporter = ${jqlText(accountId)} AND statusCategory != Done ORDER BY key`,
        pageToken,
      ),
    findRequestsAwaitingApprovalBy: (projectKeys, accountId, pageToken) =>
      searchPage(
        `project IN (${jqlList(projectKeys)}) AND approvals = pendingBy(${jqlText(accountId)}) AND statusCategory != Done ORDER BY key`,
        pageToken,
      ),
    anyContentBlocked: async () =>
      ((await get('/rest/api/3/data-policy')) as { anyContentBlocked?: boolean })
        .anyContentBlocked === true,
    projectsBlockingApps: async (projectIds) => {
      if (projectIds.length === 0) return []
      const body = (await get(
        productPath`/rest/api/3/data-policy/project?ids=${projectIds.join(',')}`,
      )) as ProjectPolicies
      return (body.projectDataPolicies ?? [])
        .filter(({ dataPolicy }) => dataPolicy?.anyContentBlocked === true)
        .map(({ id }) => id.toString())
    },
    listCommentAuthors: async (workItemId) => {
      const body = (await get(
        productPath`/rest/api/3/issue/${workItemId}/comment?orderBy=-created&maxResults=${commentLimit}`,
      )) as CommentsAnswer
      return accountIdsOf((body.comments ?? []).map(({ author }) => author))
    },
    getProjectLead: async (projectIdOrKey) =>
      ledBy(
        ((await get(productPath`/rest/api/3/project/${projectIdOrKey}`)) as ProjectAnswer).lead,
      ),
    listRecentAssignees: async (projectKey, leaverAccountId) => {
      const jql = `project = ${jqlText(projectKey)} AND assignee IS NOT EMPTY AND assignee != ${jqlText(leaverAccountId)} AND updated >= -90d ORDER BY updated DESC`
      const body = (await get(
        productPath`/rest/api/3/search/jql?jql=${jql}&fields=assignee&maxResults=${recentLimit}`,
      )) as AssigneesAnswer
      return accountIdsOf((body.issues ?? []).map(({ fields }) => fields?.assignee))
    },
    changeProjectLead: async (projectIdOrKey, accountId) => {
      await put(productPath`/rest/api/3/project/${projectIdOrKey}`, { leadAccountId: accountId })
    },
    readComponentLead: async (componentId) =>
      ledBy(((await get(productPath`/rest/api/3/component/${componentId}`)) as LedAnswer).lead),
    changeComponentLead: async (componentId, accountId) => {
      await put(productPath`/rest/api/3/component/${componentId}`, { leadAccountId: accountId })
    },
    readFilterOwner: async (filterId) => {
      try {
        return await ownerOf(
          `${productPath`/rest/api/3/filter/${filterId}`}?overrideSharePermissions=true`,
        )
      } catch (error) {
        // Jira answers 400, not 404, for a filter it cannot find or show the caller.
        if (error instanceof AppError && error.code === 'REFUSED') throw new AppError('NOT_VISIBLE')
        throw error
      }
    },
    changeFilterOwner: async (filterId, accountId) => {
      await put(productPath`/rest/api/3/filter/${filterId}/owner`, { accountId })
    },
    readDashboardOwner: (dashboardId) => ownerOf(productPath`/rest/api/3/dashboard/${dashboardId}`),
    changeDashboardOwner: async (dashboardId, accountId) => {
      const answer = (await put('/rest/api/3/dashboard/bulk/edit', {
        action: 'changeOwner',
        entityIds: [Number(dashboardId)],
        changeOwnerDetails: { newOwner: accountId, autofixName: true },
        extendAdminPermissions: true,
      })) as EntityErrors
      if (answer.entityErrors?.[dashboardId] !== undefined) throw new AppError('REFUSED')
    },
    readAssignees: async (workItemIds): Promise<Assignees> => {
      if (workItemIds.length === 0) return {}
      const ids = workItemIds.slice(0, assigneeBatch)
      const reconcile = ids.map((id) => productPath`&reconcileIssues=${id}`).join('')
      const body = (await get(
        `${productPath`/rest/api/3/search/jql?jql=${`id IN (${ids.join(', ')})`}&fields=assignee&maxResults=${assigneeBatch}`}${reconcile}`,
      )) as AssigneesAnswer
      return Object.fromEntries(
        (body.issues ?? []).map(({ id, fields }) => [id, ledBy(fields?.assignee)]),
      )
    },
    assignWorkItems: async (workItemIds, accountId) =>
      (
        (await post('/rest/api/3/bulk/issues/fields', {
          selectedActions: ['assignee'],
          selectedIssueIdsOrKeys: workItemIds,
          editedFieldsInput: {
            singleSelectClearableUserPickerFields: [{ fieldId: 'assignee', user: { accountId } }],
          },
          sendBulkNotification: true,
        })) as { taskId: string }
      ).taskId,
    readBulkTask: async (taskId): Promise<BulkTask> => {
      const body = (await get(productPath`/rest/api/3/bulk/queue/${taskId}`)) as BulkTaskAnswer
      return {
        state: unfinishedTasks.includes(body.status) ? 'running' : 'finished',
        refused: Object.keys(body.failedAccessibleIssues ?? {}),
      }
    },
    isAssignable: async (projectKey, accountId) =>
      (
        (await get(
          productPath`/rest/api/3/user/assignable/search?project=${projectKey}&accountId=${accountId}&maxResults=${1}`,
        )) as UserAnswer[]
      ).some((user) => user.accountId === accountId),
  }
}
