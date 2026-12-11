export type GlobalPermission = 'ADMINISTER'

export type JiraPort = {
  hasGlobalPermission: (permission: GlobalPermission) => Promise<boolean>
}
