import type { AppPermissionKey, JiraPort } from '../../platform/atlassian/jira/jira-port'
import type { AccessCheck } from '../../shared/pipeline'

export const jiraAccessCheck = (jira: JiraPort, prepareKey: AppPermissionKey): AccessCheck => ({
  isJiraAdmin: () => jira.hasGlobalPermission('ADMINISTER'),
  mayPrepare: () => jira.hasGlobalPermission(prepareKey),
})
