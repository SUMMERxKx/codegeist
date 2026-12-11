import { productPath, readJson, readNothing, type ProductHttp } from '../product-http'
import type {
  GlobalPermission,
  JiraPort,
  JiraProject,
  JiraUser,
  Myself,
  NamedObject,
  WorkItem,
  WorkItemType,
} from './jira-port'

type MyPermissionsAnswer = {
  permissions?: Record<string, { havePermission?: boolean } | undefined>
}

type UserAnswer = { accountId: string; accountType?: string; active?: boolean }

type Page<Value> = { values?: Value[] }

type NamedAnswer = { id: string | number; name: string }

type SearchAnswer = { issues?: { id: string; key: string; fields?: { summary?: string } }[] }

const usersPerPage = 100
const listLimit = 50
const workItemLimit = 100

const accountTypeOf = (value: string | undefined): JiraUser['accountType'] =>
  value === 'atlassian' || value === 'app' || value === 'customer' ? value : 'unknown'

const toJiraUser = (user: UserAnswer): JiraUser => ({
  accountId: user.accountId,
  accountType: accountTypeOf(user.accountType),
  active: user.active === true,
})

const toNamed = ({ id, name }: NamedAnswer): NamedObject => ({ id: id.toString(), name })

const sharedWithProject = (projectId: string) => [{ type: 'project', project: { id: projectId } }]

export const jiraAdapter = (http: ProductHttp): JiraPort => {
  const get = async (path: string) => readJson(await http({ method: 'GET', path }))
  const post = async (path: string, body: unknown) =>
    readJson(await http({ method: 'POST', path, body }))
  const remove = async (path: string) => {
    readNothing(await http({ method: 'DELETE', path }))
  }

  const hasGlobalPermission = async (permission: GlobalPermission) => {
    const body = (await get(
      productPath`/rest/api/3/mypermissions?permissions=${permission}`,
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
  ): Promise<WorkItem[]> => {
    const jql = `project = "${projectKey}" AND reporter = "${accountId}" ORDER BY created DESC`
    const body = (await get(
      productPath`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=${workItemLimit}`,
    )) as SearchAnswer
    return (body.issues ?? []).map(({ id, key, fields }) => ({
      id,
      key,
      summary: fields?.summary ?? '',
    }))
  }

  return {
    hasGlobalPermission,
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
        productPath`/rest/api/3/filter/search?filterName=${name}&accountId=${ownerAccountId}&maxResults=${listLimit}`,
      )) as Page<NamedAnswer>
      return (page.values ?? []).map(toNamed)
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
        productPath`/rest/api/3/dashboard/search?dashboardName=${name}&accountId=${ownerAccountId}&maxResults=${listLimit}`,
      )) as Page<NamedAnswer>
      return (page.values ?? []).map(toNamed)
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
      ((await get(productPath`/rest/api/3/project/${projectKey}/components`)) as NamedAnswer[]).map(
        toNamed,
      ),
    deleteComponent: (id) => remove(productPath`/rest/api/3/component/${id}`),
  }
}
