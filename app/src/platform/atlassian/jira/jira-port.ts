export type GlobalPermission = 'ADMINISTER'

export type JiraUser = {
  accountId: string
  accountType: 'atlassian' | 'app' | 'customer' | 'unknown'
  active: boolean
}

export type JiraPort = {
  hasGlobalPermission: (permission: GlobalPermission) => Promise<boolean>
  listUsers: (max: number) => Promise<JiraUser[]>
}
