import type { Paged } from '../paged'

// Jira names an app's own global permission by the app, its environment and the module key.
export type AppPermissionKey = `ari:cloud:ecosystem::extension/${string}/${string}/static/${string}`

export type GlobalPermission = 'ADMINISTER' | AppPermissionKey

// Only a Jira admin may search filters shared with nobody, so a preparer searches what they can see.
export type FilterReach = 'visible' | 'all'

export type WorkItemPermission = 'SERVICEDESK_AGENT'

export type JiraUser = {
  accountId: string
  displayName: string
  email: string | null
  accountType: 'atlassian' | 'app' | 'customer' | 'unknown'
  active: boolean
}

export type Myself = { accountId: string; displayName: string }

export type JiraProject = { id: string; key: string; name: string }

export type WorkItemType = { id: string; name: string; subtask: boolean }

export type WorkItem = { id: string; key: string; summary: string }

export type NamedObject = { id: string; name: string }

export type DescribedObject = NamedObject & { description: string }

export type LabelledWorkItem = WorkItem & { labels: string[] }

export type NewWorkItem = {
  projectId: string
  typeId: string
  summary: string
  assigneeAccountId: string
  labels: string[]
}

export type NewProjectShared = {
  name: string
  description: string
  projectId: string
}

export type NewFilter = NewProjectShared & { jql: string }

export type NewComponent = {
  name: string
  description: string
  projectKey: string
  leadAccountId: string
}

export type LedProject = JiraProject & { leadAccountId: string | null }

export type LedObject = NamedObject & { leadAccountId: string | null }

export type Assignees = Record<string, string | null>

export type BulkTask = { state: 'running' | 'finished'; refused: string[] }

export type JiraReadRef = {
  kind: 'issue' | 'project' | 'component' | 'version' | 'filter' | 'dashboard'
  id: string
  projectKey?: string
}

export type JiraPort = {
  readable: (refs: JiraReadRef[], reach: FilterReach) => Promise<string[]>
  hasGlobalPermission: (permission: GlobalPermission) => Promise<boolean>
  hasPermissionOn: (issueKey: string, permission: WorkItemPermission) => Promise<boolean>
  listUsers: (max: number) => Promise<JiraUser[]>
  getMyself: () => Promise<Myself>
  findSoftwareProject: () => Promise<JiraProject | undefined>
  listWorkItemTypes: (projectId: string) => Promise<WorkItemType[]>
  createWorkItem: (item: NewWorkItem) => Promise<WorkItem>
  listWorkItemsReportedBy: (projectKey: string, accountId: string) => Promise<LabelledWorkItem[]>
  deleteWorkItem: (id: string) => Promise<void>
  createFilter: (filter: NewFilter) => Promise<NamedObject>
  findFilters: (name: string, ownerAccountId: string) => Promise<DescribedObject[]>
  deleteFilter: (id: string) => Promise<void>
  createDashboard: (dashboard: NewProjectShared) => Promise<NamedObject>
  findDashboards: (name: string, ownerAccountId: string) => Promise<DescribedObject[]>
  deleteDashboard: (id: string) => Promise<void>
  createComponent: (component: NewComponent) => Promise<NamedObject>
  listComponents: (projectKey: string) => Promise<DescribedObject[]>
  deleteComponent: (id: string) => Promise<void>
  getUser: (accountId: string) => Promise<JiraUser>
  findOpenWorkItemsAssignedTo: (
    accountId: string,
    pageToken: string | null,
  ) => Promise<Paged<WorkItem, string>>
  listProjects: (startAt: number) => Promise<Paged<LedProject, number>>
  listComponentLeads: (projectKey: string, startAt: number) => Promise<Paged<LedObject, number>>
  listUnreleasedVersions: (projectKey: string, startAt: number) => Promise<Paged<LedObject, number>>
  findFiltersOwnedBy: (
    accountId: string,
    startAt: number,
    reach: FilterReach,
  ) => Promise<Paged<NamedObject, number>>
  findDashboardsOwnedBy: (accountId: string, startAt: number) => Promise<Paged<NamedObject, number>>
  findOpenRequestsReportedBy: (
    projectKeys: string[],
    accountId: string,
    pageToken: string | null,
  ) => Promise<Paged<WorkItem, string>>
  findRequestsAwaitingApprovalBy: (
    projectKeys: string[],
    accountId: string,
    pageToken: string | null,
  ) => Promise<Paged<WorkItem, string>>
  anyContentBlocked: () => Promise<boolean>
  projectsBlockingApps: (projectIds: string[]) => Promise<string[]>
  listCommentAuthors: (workItemId: string) => Promise<string[]>
  getProjectLead: (projectIdOrKey: string) => Promise<string | null>
  listRecentAssignees: (projectKey: string, leaverAccountId: string) => Promise<string[]>
  isAssignable: (projectKey: string, accountId: string) => Promise<boolean>
  changeProjectLead: (projectIdOrKey: string, accountId: string) => Promise<void>
  readComponentLead: (componentId: string) => Promise<string | null>
  changeComponentLead: (componentId: string, accountId: string) => Promise<void>
  readFilterOwner: (filterId: string) => Promise<string | null>
  changeFilterOwner: (filterId: string, accountId: string) => Promise<void>
  readDashboardOwner: (dashboardId: string) => Promise<string | null>
  changeDashboardOwner: (dashboardId: string, accountId: string) => Promise<void>
  readAssignees: (workItemIds: string[]) => Promise<Assignees>
  assignWorkItems: (workItemIds: string[], accountId: string) => Promise<string>
  readBulkTask: (taskId: string) => Promise<BulkTask>
}
