export type GlobalPermission = 'ADMINISTER'

export type JiraUser = {
  accountId: string
  accountType: 'atlassian' | 'app' | 'customer' | 'unknown'
  active: boolean
}

export type Myself = { accountId: string; displayName: string }

export type JiraProject = { id: string; key: string; name: string }

export type WorkItemType = { id: string; name: string; subtask: boolean }

export type WorkItem = { id: string; key: string; summary: string }

export type NamedObject = { id: string; name: string }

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

export type JiraPort = {
  hasGlobalPermission: (permission: GlobalPermission) => Promise<boolean>
  listUsers: (max: number) => Promise<JiraUser[]>
  getMyself: () => Promise<Myself>
  findSoftwareProject: () => Promise<JiraProject | undefined>
  listWorkItemTypes: (projectId: string) => Promise<WorkItemType[]>
  createWorkItem: (item: NewWorkItem) => Promise<WorkItem>
  listWorkItemsReportedBy: (projectKey: string, accountId: string) => Promise<WorkItem[]>
  deleteWorkItem: (id: string) => Promise<void>
  createFilter: (filter: NewFilter) => Promise<NamedObject>
  findFilters: (name: string, ownerAccountId: string) => Promise<NamedObject[]>
  deleteFilter: (id: string) => Promise<void>
  createDashboard: (dashboard: NewProjectShared) => Promise<NamedObject>
  findDashboards: (name: string, ownerAccountId: string) => Promise<NamedObject[]>
  deleteDashboard: (id: string) => Promise<void>
  createComponent: (component: NewComponent) => Promise<NamedObject>
  listComponents: (projectKey: string) => Promise<NamedObject[]>
  deleteComponent: (id: string) => Promise<void>
}
